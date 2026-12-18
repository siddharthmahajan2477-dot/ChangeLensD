import { createHash } from 'node:crypto';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { acquireLease } from '../backend/storage-lease.js';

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
  return { accountId: owner.accountId, key: acknowledgementKey(issueId, owner.accountId) };
}

export async function getOwnerAcknowledgement({ context }) {
  const owner = await currentOwner(context);
  if (!owner) return { canAcknowledge: false, assigned: false, at: null };
  const saved = await kvs.get(owner.key);
  return { canAcknowledge: owner.accountId === context.accountId, assigned: true, at: saved?.at ?? null };
}

export async function withOwnershipLock(issueId, run) {
  if (!/^\d{1,20}$/.test(String(issueId ?? ''))) throw new Error('Open ChangeLens from a Jira issue.');
  const key = 'cl-owner-approval:' + issueId + ':lease';
  await acquireLease(key);
  try { return await run(); }
  finally { await kvs.delete(key); }
}

export async function currentOwnerAccountId(context) {
  return (await currentOwner(context))?.accountId ?? null;
}

export async function acknowledgeOwnership({ context }) {
  return withOwnershipLock(context?.extension?.issue?.id, async () => {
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
  });
}

function acknowledgementKey(issueId, accountId) {
  const digest = createHash('sha256').update(JSON.stringify([issueId, accountId])).digest('hex');
  return 'cl-owner-ack:' + digest;
}

// Legacy acknowledgements are keyed by issue and account. Jira's assignment history
// identifies earlier candidates, but only the app's actual records establish ownership.
export async function releaseOwnership(issueId, assignee, actor, readPage) {
  const page = readPage ?? (async offset => {
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/changelog?startAt=${offset}&maxResults=100`);
    if (!response.ok) throw Error('Jira assignment history is unavailable.');
    return response.json();
  });
  try {
    const accounts = new Set([assignee, actor].filter(Boolean));
    let offset = 0;
    let total;
    do {
      const result = await page(offset);
      if (!Number.isSafeInteger(result.total) || result.total < 0 || result.total > 500 ||
          (total !== undefined && total !== result.total) || result.startAt !== offset ||
          !Array.isArray(result.values) || result.values.length + offset > result.total ||
          (!result.values.length && offset < result.total)) return { available: false };
      total = result.total;
      for (const entry of result.values) {
        if (!Array.isArray(entry.items)) return { available: false };
        for (const item of entry.items) {
          if ((item.fieldId ?? item.field)?.toLowerCase() !== 'assignee') continue;
          for (const account of [item.from, item.to]) {
            if (typeof account === 'string' && account) accounts.add(account);
          }
        }
      }
      offset += result.values.length;
    } while (offset < total);
    const acknowledged = [];
    const candidates = [...accounts];
    for (let start = 0; start < candidates.length; start += 20) {
      const batch = candidates.slice(start, start + 20);
      const records = await Promise.all(batch.map(account => kvs.get(acknowledgementKey(issueId, account))));
      acknowledged.push(...batch.filter((account, index) => Boolean(records[index]?.at)));
    }
    return { available: true, acknowledged, assignee };
  } catch {
    return { available: false };
  }
}
