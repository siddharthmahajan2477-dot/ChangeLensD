import test from 'node:test';
import assert from 'node:assert/strict';
import { assessGitHubEvidence } from '../src/release/github-assessment.js';
import { validateReleasePolicy, validateReleaseTarget } from '../src/release/policy.js';

const sha = 'a'.repeat(40);
const other = 'b'.repeat(40);
const completed = '2026-12-15T02:00:00Z';
const draft = {
  provider: 'github', workspace: 'example', repository: 'release.demo', githubRepoId: '123',
  branch: 'main', environment: 'staging', selector: '456', githubJobName: 'release-test',
  stepName: 'Verify checkout regression', maxAgeHours: 24
};

function fixture() {
  return {
    policy: validateReleasePolicy(draft),
    target: validateReleaseTarget({ commit: sha, runId: '789', stepId: '321', pullRequest: '42' }, 'github'),
    issueKey: 'CLTEST-7',
    branch: { name: 'main', commit: { sha } },
    run: { id: 789, repository: { id: 123 }, head_repository: { id: 123 }, head_sha: sha, head_branch: 'main',
      workflow_id: 456, event: 'push', status: 'completed', conclusion: 'success', run_attempt: 2 },
    jobs: { jobs: [{ id: 321, run_id: 789, run_attempt: 2, head_sha: sha, name: 'release-test', status: 'completed',
      conclusion: 'success', steps: [{ name: draft.stepName, status: 'completed', conclusion: 'success', completed_at: completed }] }] },
    pull: { number: 42, title: 'CLTEST-7 Checkout regression', merged: true, merge_commit_sha: sha, base: { repo: { id: 123 } } },
    now: Date.parse('2026-12-15T03:00:00Z')
  };
}

test('fresh GitHub run and named job and test step verify the exact commit and Jira-linked PR', () => {
  const result = assessGitHubEvidence(fixture());
  assert.equal(result.status, 'ready');
  assert.equal(result.attempt, 2);
  assert.equal(result.counts, null);
  assert.equal(result.pullRequestLink, 'https://github.com/example/release.demo/pull/42');
});

test('GitHub release rejects failures, a stale target, wrong workflow and unrelated pull requests', () => {
  for (const change of [
    input => { input.run.conclusion = 'failure'; },
    input => { input.branch.commit.sha = other; },
    input => { input.run.head_sha = other; },
    input => { input.run.workflow_id = 999; },
    input => { input.run.event = 'pull_request_target'; },
    input => { input.pull.title = 'CLTEST-70 another issue'; },
    input => { input.jobs.jobs[0].steps[0].conclusion = 'skipped'; },
    input => { input.now += 25 * 3600000; }
  ]) {
    const input = fixture();
    change(input);
    assert.equal(assessGitHubEvidence(input).status, 'blocked');
  }
});

test('missing access, an earlier attempt or an unfinished run cannot become ready', () => {
  for (const change of [
    input => { input.run.repository.id = 124; },
    input => { input.run.status = 'in_progress'; },
    input => { input.jobs.jobs = []; },
    input => { input.jobs.jobs[0].run_attempt = 1; },
    input => { input.jobs.jobs[0].steps[0].completed_at = null; }
  ]) {
    const input = fixture();
    change(input);
    assert.equal(assessGitHubEvidence(input).status, 'unknown');
  }
});

test('GitHub policy validates provider IDs and requires signing keys for Passport', () => {
  assert.throws(() => validateReleasePolicy({ ...draft, passportEnabled: true }), /Invalid signing key/);
  assert.throws(() => validateReleasePolicy({ ...draft, repository: '..' }), /repository slug/);
  assert.throws(() => validateReleaseTarget({ commit: sha, runId: 'abc', stepId: '321' }, 'github'), /GitHub Actions run ID/);
});
