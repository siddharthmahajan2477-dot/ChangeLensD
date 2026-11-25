import test from 'node:test';
import assert from 'node:assert/strict';
import { assessMatrix, brokerOrigin, matrixRequest } from '../src/release/pact-matrix.js';
import { validateReleasePolicy } from '../src/release/policy.js';

const scope = { origin: 'https://broker.example.com', provider: 'Payments', version: 'a'.repeat(40), environment: 'production' };
const row = (success, overrides = {}) => ({
  provider: { name: scope.provider, version: { number: scope.version } },
  consumer: { name: 'Checkout', version: { number: '1.8.0', environments: [{ name: scope.environment }] } },
  verificationResult: success === null ? null : {
    success, verifiedAt: '2026-11-23T10:00:00Z', _links: { self: { href: scope.origin + '/pacts/verification-results/1' } }
  },
  ...overrides
});

test('queries Pact matrix with the pinned release SHA and named environment', () => {
  const url = new URL(matrixRequest(scope.origin, scope.provider, scope.version, scope.environment));
  assert.equal(url.pathname, '/matrix');
  assert.equal(url.searchParams.get('q[][pacticipant]'), 'Payments');
  assert.equal(url.searchParams.get('q[][version]'), scope.version);
  assert.equal(url.searchParams.get('environment'), 'production');
  assert.equal(url.searchParams.get('latestby'), 'cvp');
  assert.equal(url.searchParams.get('limit'), '501');
  assert.equal(brokerOrigin('https://token@broker.example.com'), null);
  assert.equal(brokerOrigin('https://127.0.0.1'), null);
  assert.equal(brokerOrigin('https://broker.example.com/path'), null);
});

test('shows the failing deployed consumer and distinguishes a successful verification', () => {
  const blocked = assessMatrix({ summary: { deployable: false }, matrix: [row(false)] }, scope);
  const ready = assessMatrix({ summary: { deployable: true }, matrix: [row(true)] }, scope);
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.rows[0].name, 'Checkout');
  assert.equal(blocked.rows[0].version, '1.8.0');
  assert.equal(blocked.rows[0].status, 'failed');
  assert.equal(ready.status, 'ready');
  assert.notEqual(blocked.fingerprint, ready.fingerprint);
});

test('missing verification, empty matrix, other commit and other environment stay unknown', () => {
  for (const matrix of [
    [],
    [row(null)],
    [row(true, { provider: { name: scope.provider, version: { number: 'different' } } })],
    [row(true, { consumer: { name: 'Checkout', version: { number: '1.8.0', environments: [{ name: 'staging' }] } } })]
  ]) assert.equal(assessMatrix({ summary: { deployable: true }, matrix }, scope).status, 'unknown');
});

test('broker verification links cannot redirect users to a different origin', () => {
  const verificationResult = { success: true, _links: { self: { href: 'https://unrelated.example.com/verification' } } };
  const result = assessMatrix({ summary: { deployable: true }, matrix: [row(true, { verificationResult })] }, scope);
  assert.equal(result.rows[0].link, null);
});

test('a matrix hitting the limit cannot be treated as complete', () => {
  const result = assessMatrix({ summary: { deployable: true }, matrix: Array(501).fill(row(true)) }, scope);
  assert.equal(result.status, 'unknown');
  assert.equal(result.partial, true);
});

test('existing release policies start with Pact off, and active modes require a named environment', () => {
  const policy = {
    workspace: 'demo', repository: 'payments', repoUuid: '12345678-1234-1234-1234-123456789abc',
    branch: 'main', environment: 'Production', selector: 'production-check', stepName: 'Integration tests',
    configSource: 'repository', minTests: 1, maxAgeHours: 12
  };
  assert.equal(validateReleasePolicy(policy).pactMode, 'off');
  assert.throws(() => validateReleasePolicy({ ...policy, pactMode: 'required' }));
  assert.equal(validateReleasePolicy({ ...policy, pactMode: 'advisory', pactEnvironment: 'production' }).pactEnvironment, 'production');
});
