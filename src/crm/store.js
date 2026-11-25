import { CrmRuleError, emptyCrm } from './core.js';

export function crmStore(kvs) {
  const keyFor = projectId => `cl-crm:${projectId}`;
  const load = async projectId => (await kvs.get(keyFor(projectId))) ?? emptyCrm();
  const conflict = () => new CrmRuleError('CRM changed or your previous save may have succeeded. Refresh to confirm.', 'conflict');
  async function save(projectId, previous, state) {
    const key = keyFor(projectId);
    try {
      // The claim outlives an invocation. A later request can recover if a write was interrupted.
      await kvs.set(`${key}:revision:${previous}`, true, {
        keyPolicy: 'FAIL_IF_EXISTS', ttl: { unit: 'MINUTES', value: 5 }
      });
      if ((await load(projectId)).revision !== previous) throw conflict();
      await kvs.set(key, state);
    } catch (error) {
      if (error instanceof CrmRuleError || (await load(projectId)).revision !== previous) throw conflict();
      throw new CrmRuleError('CRM could not confirm the save. Refresh first. If the record is unchanged, wait for the save lock to expire before retrying.', 'unavailable');
    }
  }
  return { load, save };
}
