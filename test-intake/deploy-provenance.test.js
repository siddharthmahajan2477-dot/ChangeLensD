import test from 'node:test';
import assert from 'node:assert/strict';
import { storeDeployProvenance } from '../src/backend/deploy-provenance.js';

test('deployment provenance writes once per runtime version and does not infer timestamps', async () => {
  let writes = 0;
  let stored;
  const storage = { get: async () => stored, set: async (_, value) => { writes++; stored = value; } };
  const runtime = { appVersion: '1.2.3', environmentType: 'DEVELOPMENT' };
  const deploy = { version: '1.2.3', at: '2026-01-01T00:00:00.000Z' };
  assert.deepEqual(await storeDeployProvenance(storage, runtime, deploy),
    { version: '1.2.3', deployedAt: deploy.at, environment: 'DEVELOPMENT' });
  await storeDeployProvenance(storage, runtime, deploy);
  assert.equal(writes, 1);
  const next = await storeDeployProvenance(storage, { ...runtime, appVersion: '1.2.4' }, deploy);
  assert.equal(next.deployedAt, null);
  assert.equal(writes, 2);
});
