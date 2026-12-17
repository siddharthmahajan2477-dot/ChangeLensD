import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { signDeploymentReceipt } from '../src/release/deployment-receipt.js';
import { persistDeploymentOutcome } from '../src/release/deployment-store.js';
import { checkDeploymentPassport, signEvidence, validateBuild, validateOutcome, verifyEvidence } from '../src/release/signed-evidence.js';
import { validateReleasePolicy } from '../src/release/policy.js';

const key = () => {
  const pair = generateKeyPairSync('ed25519');
  return {
    public: pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'),
    private: pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url')
  };
};
const now = Date.parse('2026-12-15T12:00:00Z');
const iso = offset => new Date(now + offset).toISOString();
const subject = {
  installationId: '12345678-1234-1234-1234-123456789abc', projectId: '101', issueKey: 'CLTEST-7',
  provider: 'github', repoId: '123', runId: '789', commit: 'a'.repeat(40),
  artifact: 'sha256:' + 'b'.repeat(64), environment: 'staging'
};
const approval = 'c'.repeat(64);
const issuer = key();
const builder = key();
const deployment = key();
const rollback = { commit: 'd'.repeat(40), artifact: 'sha256:' + 'e'.repeat(64) };
const passport = signEvidence({ kind: 'passport', subject, approval, policy: 'f'.repeat(64), issuedAt: iso(-120000), expiresAt: iso(60000) }, issuer.private);
const observation = { commit: subject.commit, artifact: subject.artifact, environment: subject.environment,
  state: 'deployed', deploymentId: 'deploy-1', eventId: 'result-1', startedAt: iso(-60000), at: iso(-1000), controller: 'test-controller' };
const options = { passportKey: issuer.public, deploymentKey: deployment.private, now };

test('GitHub supports a signed artifact policy with distinct keys and binds numeric IDs', () => {
  const policy = validateReleasePolicy({ provider: 'github', workspace: 'org', repository: 'repo', githubRepoId: '123',
    branch: 'main', environment: 'staging', selector: '456', githubJobName: 'test', stepName: 'test', maxAgeHours: 24,
    passportEnabled: true, buildKey: builder.public, deploymentKey: deployment.public, rolloutKey: key().public });
  assert.equal(policy.passportEnabled, true);
  const build = signEvidence({ kind: 'build', subject, at: iso(-180000) }, builder.private);
  assert.deepEqual(validateBuild(verifyEvidence(build, policy.buildKey), subject, 1, now).subject, subject);
  assert.equal(checkDeploymentPassport(passport, issuer.public, subject, now).approval, approval);
  for (const changed of [{ repoId: '124' }, { runId: '790' }, { provider: undefined, repoId: undefined,
    repoUuid: '22345678-1234-1234-1234-123456789abc', runId: '32345678-1234-1234-1234-123456789abc' }]) {
    assert.throws(() => checkDeploymentPassport(passport, issuer.public, { ...subject, ...changed }, now));
  }
});

test('receipt requires observed approval match and the original valid deployment start', () => {
  const encoded = signDeploymentReceipt(observation, passport, options);
  const signed = verifyEvidence(encoded, deployment.public);
  assert.deepEqual(signed.subject, subject);
  assert.equal(signed.approval, approval);
  assert.equal(signed.passport, passport);
  assert.equal(validateOutcome(signed, now).controller, 'test-controller');
  for (const changed of [{ artifact: rollback.artifact }, { commit: rollback.commit }, { environment: 'production' },
    { artifact: undefined }, { startedAt: iso(-180000) }, { state: 'rolled-back' }, { restored: rollback }]) {
    assert.throws(() => signDeploymentReceipt({ ...observation, ...changed }, passport, options));
  }
  assert.throws(() => verifyEvidence(encoded, builder.public));
  const restored = signDeploymentReceipt({ ...observation, eventId: 'rollback-1', state: 'rolled-back', restored: rollback }, passport, options);
  const decoded = validateOutcome(verifyEvidence(restored, deployment.public), now);
  assert.deepEqual(decoded.restored, rollback);
  assert.equal(decoded.subject.artifact, subject.artifact);
});

test('retries are idempotent and a conflicting event cannot leave a deployment proof', async () => {
  const data = new Map();
  const store = {
    get: async name => data.get(name),
    set: async (name, value) => data.set(name, value),
    delete: async name => data.delete(name),
    transact() {
      const pending = new Map();
      return { set(name, value) { pending.set(name, value); return this; },
        async execute() { for (const [name, value] of pending) data.set(name, value); } };
    }
  };
  const write = (eventId, event) => persistDeploymentOutcome(store, eventId, 'proof', event, {
    acquireLease: async name => data.set(name, true),
    recordRollback: (name, value) => store.set(name, value)
  });
  const event = { ...observation, subject, approval };
  const rolledBack = { ...event, at: iso(0), state: 'rolled-back', restored: rollback };
  assert.equal(await write('rollback', rolledBack), false);
  assert.equal(await write('failed', { ...event, state: 'failed' }), true);
  assert.equal(await write('failed', event), false);
  assert.equal(data.has('proof'), false);
  assert.equal(await write('deployed', event), true);
  assert.equal(await write('deployed', event), true);
  assert.equal(await write('rollback', rolledBack), true);
  assert.equal(await write('rollback', { ...rolledBack, restored: { ...rollback, commit: subject.commit } }), false);
  assert.equal(data.has('proof:lease'), false);
});
