import { AsyncLocalStorage } from 'node:async_hooks';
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
  const scope = prefix + (context.extension.issue?.id ?? 'project') + ':';
  return {
    get: key => kvs.get(scope + key),
    set: (key, value, options = {}) => kvs.set(scope + key, value, { ttl, ...options })
  };
}

const session = new AsyncLocalStorage();
export const inStorageSession = (store,run) => session.run(store,run);
export const currentCrmStorage = () => session.getStore() ?? kvs;
