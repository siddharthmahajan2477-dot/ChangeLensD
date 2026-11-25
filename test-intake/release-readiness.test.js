import test from 'node:test';
import assert from 'node:assert/strict';
import { assessPipeline, canApproveRelease, validateReleasePolicy, validateReleaseTarget } from '../src/release/policy.js';

const repoUuid = '12345678-1234-1234-1234-123456789abc';
const runId = '22345678-1234-1234-1234-123456789abc';
const stepId = '32345678-1234-1234-1234-123456789abc';
const commit = 'a'.repeat(40);
const policy = validateReleasePolicy({
  workspace: 'dev-team', repository: 'checkout', repoUuid, branch: 'release/main',
  environment: 'Staging', selector: 'staging-ci', stepName: 'Integration tests',
  configSource: 'repository', minTests: '5', maxAgeHours: '24'
});
const target = validateReleaseTarget({ commit, runId, stepId: '{' + stepId + '}' });
const successful = { name: 'COMPLETED', result: { name: 'SUCCESSFUL' } };
const input = {
  policy, target, now: Date.parse('2026-11-23T12:00:00Z'),
  branch: { name: policy.branch, target: { hash: commit } },
  run: { uuid: runId, repository: { uuid: repoUuid }, state: successful, build_number: 24,
    target: { commit: { hash: commit }, selector: { type: 'custom', pattern: policy.selector } },
    configuration_sources: [{ source: 'repository', uri: 'bitbucket-pipelines.yml' }] },
  step: { uuid: stepId, name: policy.stepName, state: successful, completed_on: '2026-11-23T11:00:00Z' },
  report: { number_of_test_cases: 20, number_of_successful_test_cases: 20, number_of_failed_test_cases: 0 }
};

test('only matching commit, pipeline and tests produce ready evidence', () => {
  assert.equal(assessPipeline(input).status, 'ready');
  const branch = { ...input.branch, target: { hash: 'b'.repeat(40) } };
  assert.equal(assessPipeline({ ...input, branch }).status, 'blocked');
  assert.equal(assessPipeline({ ...input, report: {} }).status, 'unknown');
  assert.equal(assessPipeline({ ...input, step: { ...input.step, name: 'Unrelated tests' } }).status, 'blocked');
});

test('expired or failed test evidence cannot pass and unverifiable YAML returns unknown', () => {
  assert.equal(assessPipeline({ ...input, now: input.now + 86400000 }).status, 'blocked');
  assert.equal(assessPipeline({ ...input, report: { ...input.report,
    number_of_successful_test_cases: 19, number_of_failed_test_cases: 1 } }).status, 'blocked');
  assert.equal(assessPipeline({ ...input, run: { ...input.run, configuration_sources: [] } }).status, 'unknown');
  assert.throws(() => validateReleaseTarget({ ...target, commit: 'release/main' }));
});

test('approval requires a ready unapproved snapshot and a separate authorized approver', () => {
  const query = { state: 'ready', priorApproval: null, approvers: ['reviewer'], actor: 'reviewer', targetAuthor: 'engineer' };
  assert.equal(canApproveRelease(query), true);
  assert.equal(canApproveRelease({ ...query, state: 'unknown' }), false);
  assert.equal(canApproveRelease({ ...query, priorApproval: { at: 'earlier' } }), false);
  assert.equal(canApproveRelease({ ...query, targetAuthor: 'reviewer' }), false);
  assert.equal(canApproveRelease({ ...query, actor: 'other' }), false);
});
