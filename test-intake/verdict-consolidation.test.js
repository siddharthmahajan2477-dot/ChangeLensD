import { releaseBlockers } from '../src/rovo/release-blockers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDerivable, computeVerdict, evidenceBinding } from '../src/release/verdict.js';
import { incidentProofStatus } from '../src/release/proof-status.js';

test('incident proof and release readiness retain their distinct meanings', () => {
  const criteria = [{ verdict: 'Verified', proofAt: new Date().toISOString() }];
  const policy = { maxAgeHours: 24 };
  const binding = { criteria, releaseStates: ['ready', 'blocked'] };
  const result = computeVerdict(binding, policy);
  assert.equal(result.state, 'VERIFIED');
  assert.equal(result.readiness, 'blocked');
  assert.equal(incidentProofStatus(criteria, policy.maxAgeHours), 'Verified');
  assert.equal(assertDerivable('VERIFIED', { criteria: [] }, policy).state, 'UNAVAILABLE');
  assert.throws(() => assertDerivable('VERIFIED', { criteria: [] }, policy, { development: true }));
});

test('legacy receipts provide a read-time binding without changing the receipt', () => {
  const receipt = { binding: { snapshotId: '1', checkId: '2', runId: 'run' }, suite: 'suite' };
  assert.equal(evidenceBinding(receipt).bindingVersion, 0);
  assert.equal(evidenceBinding(receipt).checklistSnapshotId, '1');
  assert.equal(receipt.evidenceBinding, undefined);
});

test('evidence at the incident proof age boundary is unavailable', () => {
  const proofAt = '2026-01-01T00:00:00.000Z';
  const result = computeVerdict({ criteria: [{ verdict: 'Verified', proofAt }] },
    { maxAgeHours: 24, now: Date.parse('2026-01-02T00:00:00.000Z') });
  assert.equal(result.state, 'UNAVAILABLE');
  assert.equal(result.reason, 'EVIDENCE_AGED');
});

test('Rovo reports expired proof as unavailable when policy coverage is present', () => {
  const result = releaseBlockers(null, { status: 'found', maxAgeHours: 24, criteria: [
    { name: 'Checkout', verdict: 'Verified', proofAt: '2000-01-01T00:00:00.000Z' }
  ] }, null);
  assert.match(result.releaseBlockers[0].detail, /Checkout.*Unavailable/);
});
