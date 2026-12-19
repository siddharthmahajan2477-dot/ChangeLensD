import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalDenial, canApproveRelease, submitSnapshotApproval } from '../src/release/policy.js';

const reasons = {
  acknowledged: 'You acknowledged ownership of this change.',
  author: 'You saved the release target for this candidate.',
  assignee: 'You are recorded as the owner of this change.'
};
const cases = [
  ['acknowledging owner takes priority over target author', 'owner', 'owner', ['owner'], 'owner', reasons.acknowledged],
  ['target author takes priority over fallback owner', 'author', 'author', [], 'author', reasons.author],
  ['fallback assignee when nobody acknowledged', 'owner', 'author', [], 'owner', reasons.assignee],
  ['separate eligible approver', 'reviewer', 'author', ['owner'], 'owner', null],
  ['acknowledging account remains blocked after reassignment', 'owner', 'author', ['owner'], 'queue', reasons.acknowledged],
  ['queue assignee can approve when another account acknowledged', 'queue', 'author', ['owner'], 'queue', null],
  ['incomplete history prevents approval', 'reviewer', 'author', undefined, 'queue',
    'Could not verify ownership acknowledgement history. Refresh the review before approving.']
];
for (const [name, actor, targetAuthor, acknowledged, assignee, reason] of cases) {
  test('server approval path: ' + name, async () => {
    const gate = { state:'ready', actor, targetAuthor, approvers:[actor],
      ownership:{ available: Boolean(acknowledged), acknowledged, assignee } };
    const view = { digest:'candidate-digest', canApprove:canApproveRelease(gate), approvalDenial:approvalDenial(gate) };
    let writes = 0;
    const result = await submitSnapshotApproval(view, view.digest, async () => ({ at: ++writes }));
    if (reason) {
      assert.deepEqual(result, { status:'denied', reason });
      assert.equal(writes, 0);
    } else {
      assert.deepEqual(result, { at:1 });
      assert.equal(writes, 1);
    }
  });
}
test('a Jira ownership acknowledgement waits when the final approval owns the issue lease', async () => {
  const { registerHooks } = await import('node:module');
  const state = Symbol.for('changelens.approval.test');
  const locks = new Map();
  const records = new Map();
  let attempted;
  const attempt = new Promise(resolve => { attempted = resolve; });
  globalThis[state] = {
    api: { asUser: () => ({ requestJira: async () => ({ ok: true, json: async () => ({
      id: '13', fields: { assignee: { accountId: 'owner' } }
    }) }) }) },
    storage: {
      get: async key => records.get(key),
      set: async (key, value) => records.set(key, value),
      delete: async key => { locks.get(key)?.(); locks.delete(key); }
    },
    lease: async key => {
      if (locks.has(key)) { attempted(); await new Promise(resolve => locks.set(key, resolve)); }
      locks.set(key, () => {});
    }
  };
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (!context.parentURL?.endsWith('/actions/acknowledgement.js')) return next(specifier, context);
    const shared = "globalThis[Symbol.for('changelens.approval.test')]";
    const stub = {
      '@forge/api': 'export const route = () => ""; export default ' + shared + '.api;',
      '@forge/kvs': 'export const kvs = ' + shared + '.storage;',
      '../backend/storage-lease.js': 'export const acquireLease = ' + shared + '.lease;'
    }[specifier];
    return stub ? { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stub) } : next(specifier, context);
  } });
  try {
    const { acknowledgeOwnership, withOwnershipLock, releaseOwnership } = await import('../src/actions/acknowledgement.js');
    let acknowledgement;
    await withOwnershipLock('13', async () => {
      acknowledgement = acknowledgeOwnership({ context: { accountId: 'owner', extension: { issue: { id: '13' } } } });
      await attempt;
      assert.equal(records.size, 0);
    });
    assert.ok((await acknowledgement).at);
    const ownership = await releaseOwnership('13', 'queue', 'reviewer', async () => ({
      startAt: 0, total: 1, values: [{ items: [{ fieldId: 'assignee', from: 'owner', to: 'queue' }] }]
    }));
    assert.deepEqual(ownership, { available: true, acknowledged: ['owner'], assignee: 'queue' });
  } finally {
    hooks.deregister();
    delete globalThis[state];
  }
});
test('a blocked release returns blockers first and never writes even when account is excluded', async () => {
  const blockers = [{ code: 'check-pending', checkId: '1', message: 'Check pending' }];
  const result = await submitSnapshotApproval({
    status:'blocked', approvalBlockers:blockers,
    approvalEligibility:{ eligible:false, reason: reasons.author }
  }, 'digest', () => assert.fail('Unexpected approval write'));
  assert.equal(result.code, 'NOT_READY');
  assert.deepEqual(result.blockers, blockers);
});
