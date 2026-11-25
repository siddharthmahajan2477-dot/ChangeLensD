import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { argoOutcome } from '../src/release/argo-analysis.js';
import { checkDeploymentPassport, publicKeyForPrivate, signEvidence, validateBuild, validateOutcome, verifyEvidence } from '../src/release/signed-evidence.js';

function keys() {
  const result = generateKeyPairSync('ed25519');
  return {
    public: result.publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'),
    private: result.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url')
  };
}
const subject = {
  installationId: '12345678-1234-1234-1234-123456789abc', projectId: '101', issueKey: 'CLTEST-6',
  commit: 'b'.repeat(40), repoUuid: '22345678-1234-1234-1234-123456789abc',
  runId: '32345678-1234-1234-1234-123456789abc', artifact: 'sha256:' + 'a'.repeat(64), environment: 'staging'
};
const now = Date.parse('2026-11-24T12:00:00Z');
const iso = offset => new Date(now + offset).toISOString();
const approval = 'a'.repeat(64);

test('build attestation requires the configured signature, exact artifact and fresh build time', () => {
  const build = keys();
  const wrong = keys();
  const token = signEvidence({ kind: 'build', subject, at: iso(-60000) }, build.private);
  assert.equal(publicKeyForPrivate(build.private), build.public);
  const statement = verifyEvidence(token, build.public);
  assert.equal(validateBuild(statement, subject, 1, now).subject.artifact, subject.artifact);
  assert.throws(() => verifyEvidence(token, wrong.public));
  const [version, part, signature] = token.split('.');
  assert.throws(() => verifyEvidence(`${version}.${part.slice(0, -4)}.${signature}`, build.public));
  assert.throws(() => validateBuild(statement, { ...subject, commit: '1'.repeat(40) }, 1, now));
  assert.throws(() => validateBuild(statement, subject, 1, now + 3600000));
});

test('deployment passport rejects a different image digest, environment, installation or time', () => {
  const issuer = keys();
  const token = signEvidence({ kind: 'passport', subject, approval, policy: 'b'.repeat(64),
    issuedAt: iso(-60000), expiresAt: iso(300000) }, issuer.private);
  assert.equal(checkDeploymentPassport(token, issuer.public, subject, now).approval, approval);
  for (const changed of [
    { artifact: 'sha256:' + 'c'.repeat(64) }, { environment: 'production' },
    { installationId: '42345678-1234-1234-1234-123456789abc' }
  ]) assert.throws(() => checkDeploymentPassport(token, issuer.public, { ...subject, ...changed }, now));
  assert.throws(() => checkDeploymentPassport(token, issuer.public, subject, now + 300000));
});

test('only an explicit deployment result records a rollback', () => {
  const event = { kind: 'deployment', subject, approval, state: 'rolled-back', deploymentId: 'deploy-1',
    eventId: 'rollback-1', startedAt: iso(-120000), at: iso(-1000) };
  assert.equal(validateOutcome(event, now).state, 'rolled-back');
  assert.throws(() => validateOutcome({ ...event, kind: 'rollout' }, now));
  assert.throws(() => validateOutcome({ ...event, startedAt: iso(1000) }, now));
});

test('Argo metrics preserve the controller result, criteria and exact measurements', () => {
  const sample = {
    kind: 'AnalysisRun', apiVersion: 'argoproj.io/v1alpha1', metadata: { uid: 'analysis-1', annotations: {
      'changelens.io/artifact-digest': subject.artifact, 'changelens.io/environment': subject.environment,
      'changelens.io/deployment-id': 'deploy-1', 'changelens.io/approval': approval
    } },
    spec: { metrics: [{ name: 'error-rate', failureCondition: 'result > 0.01' }] },
    status: { phase: 'Failed', metricResults: [{
      name: 'error-rate', phase: 'Failed', measurements: [{ finishedAt: iso(-1000), value: '0.04' }]
    }] }
  };
  const correlation = { subject, approval, deploymentId: 'deploy-1' };
  assert.deepEqual(validateOutcome(argoOutcome(sample, correlation), now).metrics, [
    { name: 'error-rate', status: 'failed', value: 0.04, threshold: 'Fail: result > 0.01' }
  ]);
  assert.equal(argoOutcome(sample, correlation).state, 'failed');
  assert.throws(() => argoOutcome(sample, { ...correlation, deploymentId: 'different' }));
  const terminated = { ...sample, spec: { ...sample.spec, terminate: true }, status: { ...sample.status, phase: 'Successful' } };
  assert.equal(argoOutcome(terminated, correlation).state, 'inconclusive');
});
