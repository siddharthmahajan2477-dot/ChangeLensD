import { createHash } from 'node:crypto';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';

async function currentOwner(context) {
  const issueId = String(context?.extension?.issue?.id ?? '');
  if (!/^\d{1,20}$/.test(issueId)) throw new Error('Open ChangeLens from a Jira issue.');
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}?fields=assignee`, {
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) throw new Error('Could not verify Jira issue access.');
  const issue = await response.json();
  if (String(issue.id) !== issueId || !Object.hasOwn(issue.fields ?? {}, 'assignee')) {
    throw new Error('Jira did not return the issue owner.');
  }
  const owner = issue.fields.assignee;
  if (owner === null) return null;
  if (typeof owner?.accountId !== 'string' || !owner.accountId) throw new Error('Jira did not return the owner account.');
  const digest = createHash('sha256').update(JSON.stringify([issueId, owner.accountId])).digest('hex');
  return { accountId: owner.accountId, key: `cl-owner-ack:${digest}` };
}

export async function getOwnerAcknowledgement({ context }) {
  const owner = await currentOwner(context);
  if (!owner) return { canAcknowledge: false, assigned: false, at: null };
  const saved = await kvs.get(owner.key);
  return { canAcknowledge: owner.accountId === context.accountId, assigned: true, at: saved?.at ?? null };
}

export async function acknowledgeOwnership({ context }) {
  const owner = await currentOwner(context);
  if (!owner || owner.accountId !== context.accountId) {
    throw new Error('Only the current Jira assignee can acknowledge this issue.');
  }
  const record = { at: new Date().toISOString() };
  try {
    await kvs.set(owner.key, record, { keyPolicy: 'FAIL_IF_EXISTS' });
    return { at: record.at };
  } catch {
    const existing = await kvs.get(owner.key);
    if (existing?.at) return { at: existing.at };
    throw new Error('Could not confirm acknowledgement. Reload to check before retrying.');
  }
}
