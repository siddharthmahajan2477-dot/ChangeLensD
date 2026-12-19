import { evidenceDeadline } from './verdict.js';
export function assessGitHubEvidence({ policy, target, issueKey, branch, run, jobs, pull, now }) {
  const githubUrl = 'https://github.com/' + policy.workspace + '/' + policy.repository;
  const result = (status, reason, extra = {}) => ({
    status, provider: 'github', reasons: reason ? [reason] : [], ...extra
  });
  if (String(run?.id) !== target.runId || String(run?.repository?.id) !== policy.githubRepoId ||
      String(run.head_repository?.id) !== policy.githubRepoId) {
    return result('unknown', 'The Actions run or its repository could not be verified.');
  }
  const info = { link: githubUrl + '/actions/runs/' + target.runId, attempt: run.run_attempt };
  if (branch?.name !== policy.branch || !/^[a-f0-9]{40}$/.test(branch.commit?.sha ?? '')) {
    return result('unknown', 'The configured GitHub branch head could not be verified.', info);
  }
  if (branch.commit.sha !== target.commit || run.head_sha !== target.commit || run.head_branch !== policy.branch) {
    return result('blocked', 'The GitHub branch head or workflow run does not match this release commit.', info);
  }
  if (String(run.workflow_id) !== policy.selector || !['push', 'workflow_dispatch'].includes(run.event)) {
    return result('blocked', 'Use the configured workflow triggered by a push or manual dispatch in the release repository.', info);
  }
  if (target.pullRequest) {
    const references = [pull?.title, pull?.head?.ref].flatMap(value =>
      typeof value === 'string' ? value.toUpperCase().match(/\b[A-Z][A-Z0-9_]*-\d+\b/g) ?? [] : []);
    const exactCommit = (String(pull?.head?.repo?.id) === policy.githubRepoId && pull.head.sha === target.commit) ||
      (pull?.merged === true && pull.merge_commit_sha === target.commit);
    if (String(pull?.number) !== target.pullRequest || String(pull?.base?.repo?.id) !== policy.githubRepoId ||
        !references.includes(issueKey) || !exactCommit) {
      return result('blocked', 'The selected pull request must reference this Jira key and match the release commit.', info);
    }
    info.pullRequestLink = githubUrl + '/pull/' + target.pullRequest;
  }
  if (run.status !== 'completed') return result('unknown', 'The GitHub workflow is still running.', info);
  if (run.conclusion !== 'success') return result('blocked', 'The completed GitHub workflow did not succeed.', info);
  const job = Array.isArray(jobs?.jobs) ? jobs.jobs.find(item => String(item?.id) === target.stepId) : null;
  if (!job || String(job.run_id) !== target.runId || job.head_sha !== target.commit ||
      (job.run_attempt != null && job.run_attempt !== run.run_attempt)) {
    return result('unknown', 'The selected job could not be verified in the current workflow attempt.', info);
  }
  if (job.name !== policy.githubJobName) return result('blocked', 'The job name does not match the Jira release policy.', info);
  if (job.status !== 'completed') return result('unknown', 'The required GitHub job is still running.', info);
  const steps = Array.isArray(job.steps) ? job.steps.filter(step => step?.name === policy.stepName) : [];
  if (job.conclusion !== 'success' || steps.length !== 1 || steps[0].status !== 'completed' || steps[0].conclusion !== 'success') {
    return result('blocked', 'The required job must complete successfully and include exactly one successful test step with the configured name.', info);
  }
  const completedAt = typeof steps[0].completed_at === 'string' ? Date.parse(steps[0].completed_at) : NaN;
  if (!Number.isFinite(now) || !Number.isFinite(completedAt) || completedAt > now) {
    return result('unknown', 'The GitHub test step completion time could not be verified.', info);
  }
  if (now > evidenceDeadline(completedAt, policy.maxAgeHours)) return result('blocked', 'The GitHub test evidence has expired.', info);
  return result('ready', '', { ...info, completedAt: new Date(completedAt).toISOString(), counts: null,
    jobName: policy.githubJobName, testStep: policy.stepName });
}
