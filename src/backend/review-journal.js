import {acquireLease} from './storage-lease.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { kvs, WhereConditions } from '@forge/kvs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function same(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
function entryHash(entry) {
  return digest(JSON.stringify([entry.previous, entry.sequence, entry.actor, entry.at,
    entry.operation, entry.phase, entry.requestHash, ...(entry.operationId ? [entry.operationId] : [])]));
}

// Keep a bounded chain and an independent head. Atomically publish both.
export async function journal(context, operation, phase, requestHash, record, operationId) {
  const base = 'cl-journal:' + context.extension.project.id;
  const lock = base + ':lease';
  await acquireLease(lock);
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
    if (operationId && entries.some(item => item.operationId === operationId && item.phase === phase)) return;
    const entry = { previous: head ?? '', sequence: (entries.at(-1)?.sequence ?? 0) + 1,
      actor: context.accountId, at: new Date().toISOString(), operation, phase, requestHash, ...(operationId ? {operationId} : {}) };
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

const receiptTtl = {unit:'DAYS',value:1};

async function finishReceipt(project, pendingKey, pending) {
  const {actor, operation, hash, id, result} = pending;
  await journal({accountId:actor,extension:{project:{id:project}}},operation,
    result?.status ?? 'returned',hash,undefined,id);
  await kvs.transact()
    .set('cl-operation:' + id,{phase:'complete',result},undefined,{ttl:receiptTtl})
    .delete(pendingKey).execute();
}

async function recoverOutcomes(project, prefix) {
  const page = await kvs.query().where('key',WhereConditions.beginsWith(prefix)).limit(2).getMany();
  for (const item of page.results) await finishReceipt(project,item.key,item.value);
}

export async function auditedWrite(context, operation, hash, id, perform, replay) {
  const key = 'cl-operation:' + id;
  const project = context.extension.project.id;
  const prefix = 'cl-audit-pending:' + project + ':';
  const lease = key + ':lease';
  await acquireLease(lease);
  try {
    await recoverOutcomes(project,prefix).catch(() => {});
    const prior = await kvs.get(key);
    if (prior?.phase === 'started') throw Error('Outcome unconfirmed. Check Jira before retrying.');
    let result = prior?.result;
    if (!prior) {
      await journal(context,operation,'requested',hash,undefined,id);
      await kvs.set(key,{phase:'started'},{ttl:receiptTtl});
      result = await perform();
    }
    // Store only the result needed for replay. CRM rebuilds its view under live permissions.
    const receipt = operation.startsWith('jiraCrm:') && result.status === 'saved' ? {status:'saved'} : result;
    if (prior?.phase !== 'complete') {
      try {
        const pending = {actor:context.accountId,operation,hash,id,result:receipt};
        await kvs.transact()
          .set(key,{phase:'returned',result:receipt},undefined,{ttl:receiptTtl})
          .set(prefix + id,pending,undefined,{ttl:receiptTtl}).execute();
        await finishReceipt(project,prefix + id,pending);

      } catch { /* Preserve the confirmed business outcome; retained receipts support reconciliation. */ }
    }
    return prior ? replay(result) : result;
  } finally {
    await kvs.delete(lease).catch(() => {});
  }
}
