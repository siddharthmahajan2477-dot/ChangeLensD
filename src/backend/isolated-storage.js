import { createHash } from 'node:crypto';
import { kvs } from '@forge/kvs';

export function isolatedKeys(context) {
  const actor = createHash('sha256').update(context.accountId).digest('hex');
  const prefix = 'shadow:' + actor + ':' + context.extension.project.id + ':';
  return { prefix, active: prefix + 'active' };
}
const ttl = { unit: 'MINUTES', value: 15 };
export async function isolate(context) {
  await kvs.set(isolatedKeys(context).active, true, { ttl });
}
export async function isolated(context) {
  return await kvs.get(isolatedKeys(context).active) === true;
}
export function isolatedStore(context) {
  const { prefix } = isolatedKeys(context);
  return {
    get: key => kvs.get(prefix + key),
    set: (key, value, options = {}) => kvs.set(prefix + key, value, { ttl, ...options })
  };
}
