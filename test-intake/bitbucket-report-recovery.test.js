import test from 'node:test';
import assert from 'node:assert/strict';
import { bitbucketReportRecovery } from '../src/release/policy.js';

test('Bitbucket report 404 offers the exact step only for a confirmed repository, run and step', () => {
  const policy = { workspace:'workspace', repository:'repository', repoUuid:'a0000000-0000-0000-0000-000000000000' };
  const target = { runId:'b0000000-0000-0000-0000-000000000000', stepId:'c0000000-0000-0000-0000-000000000000' };
  const run = { uuid:target.runId, repository:{uuid:policy.repoUuid}, build_number:4 };
  const step = { uuid:target.stepId };
  const recovery = bitbucketReportRecovery(policy, target, run, step, 404);
  assert.equal(recovery.message, 'Bitbucket test report returned 404.');
  assert.equal(recovery.link, 'https://bitbucket.org/workspace/repository/pipelines/results/4/steps/%7B' + target.stepId + '%7D');
  assert.equal(bitbucketReportRecovery(policy, target, run, {}, 404).link, null);
  assert.equal(bitbucketReportRecovery(policy, target, null, step, 404).link, null);
  assert.equal(bitbucketReportRecovery(policy, target, run, step, 403), null);
});