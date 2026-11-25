import api, { getAppContext, route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { receivePostmark } from './postmark.js';
import {receiveReply,startCorrespondence} from './correspondence.js';
import { indexDuplicateIssue, indexedDuplicateIds, referenceFromLabels } from '../intake/duplicate-index.js';

const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };

export async function inboundEmail(request) {
  const installationId = process.env.CL_EMAIL_INSTALLATION_ID;
  if (!installationId || getAppContext().installationAri.installationId !== installationId) {
    return { outputKey: 'unavailable' };
  }
  const result = await receivePostmark(request, {
    secret: process.env.CL_POSTMARK_WEBHOOK_SECRET,
    projectId: process.env.CL_EMAIL_PROJECT_ID,
    issueTypeId: process.env.CL_EMAIL_ISSUE_TYPE_ID,
    allowedSenders: process.env.CL_EMAIL_ALLOWED_SENDERS,
    senderCodeHashes: process.env.CL_EMAIL_SENDER_CODE_HASHES,
    mailboxGatewaySecret: process.env.CL_EMAIL_MAILBOX_GATEWAY_SECRET
  }, {
    reserve: (key, value) => kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' }),
    receiveReply,startCorrespondence,
    read: key => kvs.get(key),
    save: (key, value) => kvs.set(key, value),
    indexIssue: (issue, mail) => indexDuplicateIssue(process.env.CL_EMAIL_PROJECT_ID, issue.id, mail.subject, mail.reference),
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
  if (!id || String(id) !== process.env.CL_EMAIL_PROJECT_ID ||
      getAppContext().installationAri.installationId !== process.env.CL_EMAIL_INSTALLATION_ID) return { configured: false };
  const response = await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectId=${id}&permissions=ADMINISTER_PROJECTS`);
  if (!response.ok || (await response.json()).permissions?.ADMINISTER_PROJECTS?.havePermission !== true) {
    throw new Error('Project administrator access is required.');
  }
  const data = await kvs.query().where('key', WhereConditions.beginsWith('cl-email-')).limit(40).getMany();
  const rows = [];
  for (const { key, value } of data.results) {
    if (value.projectId !== String(id)) continue;
    if (!['reserved', 'duplicate-review'].includes(value.state) && !['partial', 'manual-review'].includes(value.attachmentStatus)) continue;
    if (value.issueKey) {
      const issue = await api.asUser().requestJira(route`/rest/api/3/issue/${value.issueKey}?fields=project`);
      if (!issue.ok || String((await issue.json()).fields?.project?.id) !== String(id)) continue;
    }
    const status = value.state === 'reserved' ? 'issue creation unconfirmed' :
      value.state === 'duplicate-review' ? 'held for duplicate review' : value.attachmentStatus;
    rows.push({ label: key, status, issueKey: value.issueKey, at: value.at });
  }
  return { configured: true, rows, partial: Boolean(data.nextCursor) };
}
