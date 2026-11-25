import { createHash, randomInt } from 'node:crypto';
import { kvs } from '@forge/kvs';

const digest = value => createHash('sha256').update(value).digest('hex');
const ttl = { unit: 'MINUTES', value: 10 };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export class WriteWindowFull extends Error {}

// Serialize the three counters in one installation. An abandoned lease expires.
export async function reserveWrite(context) {
  const lock = 'cl-write-window:lease';
  const started = Date.now();
  let acquired = false;
  for (let attempt = 0; attempt < 4 && !acquired; attempt++) {
    try {
      await kvs.set(lock, true, { keyPolicy: 'FAIL_IF_EXISTS', ttl });
      acquired = true;
    } catch {
      if (attempt < 3) await pause(randomInt(12, 40));
    }
  }
  if (!acquired) throw Error('Request unavailable.');
  try {
    const scopes = [
      ['account:' + digest(context.accountId), 60],
      ['project:' + context.extension.project.id, 240],
      ['installation', 600]
    ];
    const now = Date.now();
    const transaction = kvs.transact();
    await Promise.all(scopes.map(async ([scope, capacity]) => {
      const head = 'cl-write-window:' + scope;
      const cursor = (await kvs.get(head)) ?? 0;
      if (!Number.isInteger(cursor) || cursor < 0 || cursor >= capacity) throw Error('Request unavailable.');
      const slot = head + ':' + cursor;
      const previous = await kvs.get(slot);
      if (previous != null && previous > now - 60000) throw new WriteWindowFull('Request unavailable.');
      transaction.set(slot, now, undefined, { ttl });
      transaction.set(head, (cursor + 1) % capacity, undefined, { ttl });
    }));
    if (Date.now() - started > 30000) throw Error('Request unavailable.');
    await transaction.execute();
  } finally {
    if (Date.now() - started < 60000) await kvs.delete(lock);
  }
}
