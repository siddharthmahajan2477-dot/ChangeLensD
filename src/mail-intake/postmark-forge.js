import { canAutomate } from '../config/automation-forge.js';
import { randomBytes } from 'node:crypto';
import api, { getAppContext, route, webTrigger } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { acquireLease } from '../backend/storage-lease.js';
import { receivePostmark } from './postmark.js';
import {receiveReply,startCorrespondence} from './correspondence.js';
import { indexDuplicateIssue, indexedDuplicateIds, referenceFromLabels } from '../intake/duplicate-index.js';

const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };

const projectIdPattern = /^\d{1,20}$/;
const addressPattern = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const configKey = id => `postmark-project:${id}`;

async function projectSettings(id) {
  if (!projectIdPattern.test(id)) return null;
  return kvs.getSecret(configKey(id));
}

function legacySettings(id) {
  if (!process.env.CL_EMAIL_INSTALLATION_ID || id !== process.env.CL_EMAIL_PROJECT_ID ||
      getAppContext().installationAri.installationId !== process.env.CL_EMAIL_INSTALLATION_ID) return null;
  return {
    secret: process.env.CL_POSTMARK_WEBHOOK_SECRET, projectId: id,
    issueTypeId: process.env.CL_EMAIL_ISSUE_TYPE_ID, allowedSenders: process.env.CL_EMAIL_ALLOWED_SENDERS,
    senderCodeHashes: process.env.CL_EMAIL_SENDER_CODE_HASHES,
    mailboxGatewaySecret: process.env.CL_EMAIL_MAILBOX_GATEWAY_SECRET
  };
}

export async function emailConfigured(id) {
  const settings = await projectSettings(id) ?? legacySettings(id);
  return Boolean(settings?.secret && settings?.issueTypeId && settings?.allowedSenders);
}

export async function issueTypes(id) {
  const response = await api.asUser().requestJira(route`/rest/api/3/project/${id}?expand=issueTypes`);
  if (!response.ok) throw new Error('Could not load issue types for this project.');
  const project = await response.json();
  if (!Array.isArray(project.issueTypes)) throw new Error('Jira did not return project issue types.');
  return project.issueTypes.filter(type => type.subtask === false && projectIdPattern.test(String(type.id)))
    .map(type => ({ id: String(type.id), name: type.name }));
}

async function currentSender(context) {
  try {
    const response = await api.asUser().requestJira(route`/rest/api/3/myself`);
    if (!response.ok) return null;
    const user = await response.json();
    const email = typeof user.emailAddress === 'string' ? user.emailAddress.trim().toLowerCase() : '';
    return user.accountId === context.accountId && email.length <= 254 && addressPattern.test(email) ? email : null;
  } catch {
    return null;
  }
}

export async function getEmailIntakeSetup({context}) {
  const id = String(context.extension.project.id);
  const [settings, types, defaultSender] = await Promise.all([
    projectSettings(id), issueTypes(id), currentSender(context)
  ]);
  const active = settings ?? legacySettings(id);
  return { issueTypes: types, savedIssueType: active?.issueTypeId, defaultSender,
    allowedSenders: active?.allowedSenders, receiver: settings?.receiver,
    configured: Boolean(active?.secret && active?.issueTypeId && active?.allowedSenders) };
}

export async function saveEmailIntakeSetup({context, payload}) {
  const id = String(context.extension.project.id);
  const { issueTypeId, allowedSenders } = payload;
  const receiver = typeof payload.receiver === 'string' ? payload.receiver.trim().toLowerCase() : '';
  if (receiver.length > 254 || !addressPattern.test(receiver)) throw new Error('Enter the Postmark inbound email address.');
  if (!projectIdPattern.test(id) || typeof issueTypeId !== 'string' ||
      typeof allowedSenders !== 'string' || allowedSenders.length > 4096) throw new Error('Enter a valid issue type and sender list.');
  const senders = [...new Set(allowedSenders.split(/[\n,]/).map(email => email.trim().toLowerCase()).filter(Boolean))];
  if (!senders.length || senders.length > 25 || senders.some(email => email.length > 254 || !addressPattern.test(email))) {
    throw new Error('Enter up to 25 allowed sender addresses, one per line or separated by commas.');
  }
  if (!(await issueTypes(id)).some(type => type.id === issueTypeId)) throw new Error('Select an issue type from this project.');
  const url = new URL(await webTrigger.getUrl('cl-postmark-inbound'));
  url.searchParams.set('project', id);
  const lease = `postmark-project-setup:${id}`;
  await acquireLease(lease);
  try {
    const current = await projectSettings(id);
    const secret = current?.secret ?? randomBytes(32).toString('base64url');
    await kvs.setSecret(configKey(id), { secret, issueTypeId, receiver, allowedSenders: senders.join(',') });
    return { url: url.toString(), username: 'changelens', secret };
  } finally {
    await kvs.delete(lease);
  }
}

export async function inboundEmail(request) {
  const projects = request?.queryParameters?.project;
  const browserManaged = projects !== undefined;
  if (browserManaged && (!Array.isArray(projects) || projects.length !== 1)) return { outputKey: 'invalid' };
  const projectId = browserManaged ? projects[0] : process.env.CL_EMAIL_PROJECT_ID;
  const settings = browserManaged ? await projectSettings(projectId) : legacySettings(projectId);
  if (!settings) return { outputKey: 'unavailable' };
  const receiptKey = key => browserManaged ? `cl-email-project-${projectId}-${key.slice('cl-email-'.length)}` : key;
  const result = await receivePostmark(request, { ...settings, projectId }, {
    mayProcessMail: () => canAutomate(projectId, 'emailIntake'),
    reserve: (key, value) => kvs.set(receiptKey(key), value, { keyPolicy: 'FAIL_IF_EXISTS' }),
    receiveReply: browserManaged ? undefined : receiveReply,
    startCorrespondence: browserManaged ? undefined : startCorrespondence,
    read: key => kvs.get(receiptKey(key)),
    save: (key, value) => kvs.set(receiptKey(key), value),
    indexIssue: (issue, mail) => indexDuplicateIssue(projectId, issue.id, mail.subject, mail.reference),
    findExistingChange: async (projectId, reference) => {
      if (!/^[a-z\d][a-z\d-]{2,63}$/.test(reference)) throw new Error('Invalid change ID.');
      const client = api.asApp();
      const index = await indexedDuplicateIds(projectId, '', reference);
      for (const id of index.ids) {
        const response = await client.requestJira(route`/rest/api/3/issue/${id}?fields=project,labels`);
        if ([403, 404].includes(response.status)) continue;
        if (!response.ok) throw new Error('Could not check the saved change ID.');
        const issue = await response.json();
        if (String(issue.fields?.project?.id) === projectId && referenceFromLabels(issue.fields?.labels) === reference) return true;
      }
      const result = await client.requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST', headers, body: JSON.stringify({ jql: `project = ${projectId} AND labels = "cl-change-${reference}"`, fields: ['labels'], maxResults: 1 })
      });
      if (!result.ok) throw new Error('Could not check Jira for the change ID.');
      const data = await result.json();
      if (!Array.isArray(data.issues)) throw new Error('Jira did not return change ID results.');
      return data.issues.length > 0;
    },
    create: issue => api.asApp().requestJira(route`/rest/api/3/issue`, {
      method: 'POST', headers, body: JSON.stringify(issue)
    }),
    upload: async (issueKey, files) => {
      const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/attachments`, {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': files.contentType, 'X-Atlassian-Token': 'no-check' },
        body: files.body
      });
      if (!response.ok) return false;
      const uploaded = await response.json();
      return Array.isArray(uploaded) && uploaded.length === files.count;
    },
    findCreated: async (projectId, marker) => {
      const response = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST', headers, body: JSON.stringify({
          jql: `project = ${projectId} AND labels = "${marker}"`,
          fields: ['labels', 'project'], maxResults: 2
        })
      });
      if (!response.ok) return null;
      const data = await response.json();
      const issue = data.issues?.[0];
      if (data.isLast !== true || data.nextPageToken || data.issues?.length !== 1 ||
          String(issue?.fields?.project?.id) !== projectId ||
          !issue?.fields?.labels?.includes(marker) || !/^[A-Z][A-Z0-9_]*-\d+$/.test(issue?.key ?? '')) return null;
      return issue.key;
    },
    report: () => console.warn('ChangeLens inbound email needs review')
  });
  return { outputKey: result };
}

export async function getEmailRecovery({ context }) {
  const id = context?.extension?.project?.id;
  if (!id || !await emailConfigured(String(id))) return { configured: false };
  const response = await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectId=${id}&permissions=ADMINISTER_PROJECTS`);
  if (!response.ok || (await response.json()).permissions?.ADMINISTER_PROJECTS?.havePermission !== true) {
    throw new Error('Project administrator access is required.');
  }
  const browserManaged = Boolean(await projectSettings(String(id)));
  const prefix = browserManaged ? `cl-email-project-${id}-` : 'cl-email-';
  const data = await kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(40).getMany();
  const rows = [];
  for (const { key, value } of data.results) {
    if (value.projectId !== String(id)) continue;
    if (!(browserManaged && value.state === 'created') && !['reserved', 'duplicate-review'].includes(value.state) && !['partial', 'manual-review'].includes(value.attachmentStatus)) continue;
    if (value.issueKey) {
      const issue = await api.asUser().requestJira(route`/rest/api/3/issue/${value.issueKey}?fields=project`);
      if (!issue.ok || String((await issue.json()).fields?.project?.id) !== String(id)) continue;
    }
    const status = value.state === 'reserved' ? 'issue creation unconfirmed' :
      value.state === 'duplicate-review' ? 'held for duplicate review' :
      value.attachmentStatus === 'none' ? 'Jira issue created' : value.attachmentStatus;
    rows.push({ label: key, status, issueKey: value.issueKey, at: value.at });
  }
  return { configured: true, rows, partial: Boolean(data.nextCursor) };
}
