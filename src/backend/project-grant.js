import {acquireLease} from './storage-lease.js';
import { createHash } from 'node:crypto';
import { kvs } from '@forge/kvs';
import { validateConfig } from '../mail-intake/core.js';

const keyFor = project => {
  if (!/^\d{1,20}$/.test(project)) throw Error('Project unavailable.');
  return 'cl-system:intake:' + project;
};
function fingerprint(project, config) {
  const rule = validateConfig(config);
  return createHash('sha256').update(JSON.stringify([project, rule.enabled,
    rule.scope, [...rule.issueTypeIds].sort()])).digest('hex');
}
export async function prepareIntakeGrant(project, rule) {
  const hash = fingerprint(project,rule);
  await kvs.set(keyFor(project) + ':pending',hash);
}
export async function saveIntakeGrant(project, verifiedProperty) {
  const key = keyFor(project), hash = fingerprint(project, verifiedProperty);
  await kvs.transact().set(key,hash).delete(key + ':pending').execute();
}
export async function permitsIntake(project, verifiedProperty) {
  if (!verifiedProperty?.enabled) return false;
  const key = keyFor(project);
  const expected = fingerprint(project, verifiedProperty);
  if (await kvs.get(key) === expected) return true;
  const lease = key + ':writer';
  await acquireLease(lease);
  try {
    const current = await kvs.get(key);
    if (current === expected) return true;
    const pending = await kvs.get(key + ':pending');
    if (pending === expected || (current == null && pending == null)) {
      await saveIntakeGrant(project,verifiedProperty);
      return true;
    }
    return false;
  } finally { await kvs.delete(lease); }
}
