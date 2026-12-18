import { createHash } from 'node:crypto';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { issueTypes } from './postmark-forge.js';
import { jiraIssue } from './postmark.js';

const messageIdPattern = /^[a-zA-Z0-9_-]{1,64}$/;
const keyPattern = /^[A-Z][A-Z0-9_]*-\d+$/;
const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };

async function connect() {
  const inbox = api.asUser().withProvider('changelens-gmail', 'changelens-gmail-api');
  if (!await inbox.hasCredentials()) await inbox.requestCredentials();
  return inbox;
}

async function read(inbox, path) {
  const result = await inbox.fetch('/gmail/v1/users/me' + path);
  if (!result.ok) throw new Error('Gmail could not read the requested inbox data.');
  return result.json();
}

function header(message, name) {
  const value = message.payload?.headers?.find(entry => entry.name?.toLowerCase() === name)?.value;
  return typeof value === 'string' ? value : '';
}

function textBody(part) {
  if (!part || part.filename || part.headers?.some(({ name, value }) =>
    name?.toLowerCase() === 'content-disposition' && /^attachment/i.test(value))) return '';
  if (part.mimeType === 'text/plain' && typeof part.body?.data === 'string' && part.body.data.length <= 256000) {
    return Buffer.from(part.body.data, 'base64url').toString('utf8').trim();
  }
  if (!['multipart/alternative', 'multipart/mixed', 'multipart/related'].includes(part.mimeType)) return '';
  for (const child of part.parts ?? []) {
    const body = textBody(child);
    if (body) return body;
  }
  return '';
}

export async function listGmailMessages({ context }) {
  const inbox = await connect();
  const profile = await read(inbox, '/profile');
  const list = await read(inbox, '/messages?labelIds=INBOX&maxResults=10');
  const messages = await Promise.all((list.messages ?? []).slice(0, 10)
    .filter(message => typeof message.id === 'string' && messageIdPattern.test(message.id))
    .map(message => read(inbox, '/messages/' + message.id + '?format=metadata&metadataHeaders=Subject')));
  return {
    mailbox: profile.emailAddress,
    issueTypes: await issueTypes(String(context.extension.project.id)),
    messages: messages.map(message => ({ id: message.id, subject: header(message, 'subject') || '(No subject)' }))
  };
}

async function duplicate(marker, projectId) {
  const saved = await kvs.get(marker);
  if (keyPattern.test(saved?.issueKey ?? '')) {
    const issue = await api.asUser().requestJira(route`/rest/api/3/issue/${saved.issueKey}?fields=project`);
    if (issue.ok && String((await issue.json()).fields?.project?.id) === projectId) {
      return { status: 'duplicate', issueKey: saved.issueKey };
    }
    return { status: 'duplicate' };
  }
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST', headers,
    body: JSON.stringify({ jql: `project = ${projectId} AND labels = "${marker}"`, fields: ['project'], maxResults: 2 })
  });
  if (response.ok) {
    const { issues } = await response.json();
    const issue = issues?.length === 1 ? issues[0] : null;
    if (keyPattern.test(issue?.key ?? '') && String(issue.fields?.project?.id) === projectId) {
      await kvs.set(marker, { issueKey: issue.key });
      return { status: 'duplicate', issueKey: issue.key };
    }
  }
  return { status: 'pending' };
}

export async function createIssueFromGmail({ context, payload }) {
  const { messageId, issueTypeId } = payload;
  const projectId = String(context.extension.project.id);
  if (typeof messageId !== 'string' || !messageIdPattern.test(messageId) || !/^\d{1,20}$/.test(projectId) ||
      !(await issueTypes(projectId)).some(type => type.id === issueTypeId)) return { status: 'invalid' };

  const inbox = await connect();
  const profile = await read(inbox, '/profile');
  if (typeof profile.emailAddress !== 'string' || !profile.emailAddress) return { status: 'invalid' };
  const message = await read(inbox, '/messages/' + messageId + '?format=full');
  if (message.id !== messageId || !message.labelIds?.includes('INBOX')) return { status: 'invalid' };
  const text = textBody(message.payload);
  if (!text) return { status: 'plain-text-unavailable' };

  const marker = 'cl-gmail-' + createHash('sha256')
    .update(JSON.stringify([projectId, profile.emailAddress.toLowerCase(), messageId])).digest('hex');
  try {
    await kvs.set(marker, { state: 'creating' }, { keyPolicy: 'FAIL_IF_EXISTS' });
  } catch (error) {
    if (!await kvs.get(marker)) throw error;
    return duplicate(marker, projectId);
  }
  const mail = {
    sender: header(message, 'from').slice(0, 320),
    subject: (header(message, 'subject').replace(/\s+/g, ' ').trim() || '(No subject)').slice(0, 255),
    text, attachments: []
  };
  const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST', headers, body: JSON.stringify(jiraIssue(mail, projectId, issueTypeId, marker, 'Gmail import'))
  });
  if ([400, 401, 403, 404, 422, 429].includes(response.status)) {
    await kvs.delete(marker);
    return { status: 'jira-rejected' };
  }
  if (response.status !== 201) return { status: 'pending' };
  const issue = await response.json();
  if (!keyPattern.test(issue?.key ?? '')) return { status: 'pending' };
  await kvs.set(marker, { issueKey: issue.key });
  return { status: 'created', issueKey: issue.key };
}
