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
export async function saveIntakeGrant(project, verifiedProperty) {
  await kvs.set(keyFor(project), fingerprint(project, verifiedProperty));
}
export async function permitsIntake(project, verifiedProperty) {
  if (!verifiedProperty?.enabled) return false;
  const key = keyFor(project);
  const expected = fingerprint(project, verifiedProperty);
  let current = await kvs.get(key);
  // Older installations already have the Jira admin-controlled project property.
  if (current == null) {
    try { await kvs.set(key, expected, {keyPolicy:'FAIL_IF_EXISTS'}); }
    catch { /* Re-read the winning grant, including concurrent disable. */ }
    current = await kvs.get(key);
  }
  return current === expected;
}
