import { createHash, timingSafeEqual } from 'node:crypto';
import { kvs } from '@forge/kvs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function same(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
function entryHash(entry) {
  return digest(JSON.stringify([entry.previous, entry.sequence, entry.actor, entry.at,
    entry.operation, entry.phase, entry.requestHash]));
}

// Keep a bounded chain and an independent head. Atomically publish both.
export async function journal(context, operation, phase, requestHash, record) {
  const base = 'cl-journal:' + context.extension.project.id;
  const lock = base + ':lease';
  await kvs.set(lock, true, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { unit: 'MINUTES', value: 10 } });
  try {
    const [history, head] = await Promise.all([kvs.get(base), kvs.get(base + ':head')]);
    const entries = history ?? [];
    if (!Array.isArray(entries) || entries.length > 100 ||
        (head == null) !== (history == null) || (history != null && !entries.length)) throw Error('Journal unavailable.');
    for (const [index, entry] of entries.entries()) {
      if (!same(entry.hash, entryHash(entry)) ||
          (index && (!same(entry.previous, entries[index - 1].hash) ||
            entry.sequence !== entries[index - 1].sequence + 1))) throw Error('Journal unavailable.');
    }
    if (head && !same(head, entries.at(-1)?.hash)) throw Error('Journal unavailable.');
    if (record) {
      const existing = await kvs.get(record.key);
      if (existing != null) {
        if (!same(requestHash, requestDigest(existing))) throw Error('Conflicting record.');
        return;
      }
    }
    const entry = { previous: head ?? '', sequence: (entries.at(-1)?.sequence ?? 0) + 1,
      actor: context.accountId, at: new Date().toISOString(), operation, phase, requestHash };
    entry.hash = entryHash(entry);
    const transaction = kvs.transact().set(base, [...entries.slice(-99), entry]).set(base + ':head', entry.hash);
    if (record) transaction.set(record.key, record.value);
    await transaction.execute();
  } finally {
    await kvs.delete(lock);
  }
}
export function auditedOperation(name, data) {
  if (name === 'jiraCrm') return !['overview','account'].includes(data.action);
  return name === 'approveReleaseSnapshot' || name === 'recordOperationalReview' ||
    (name === 'saveReview' && data.kind === 'decision');
}
export const requestDigest = value => digest(JSON.stringify(value));
