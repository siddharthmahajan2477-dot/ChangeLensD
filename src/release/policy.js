const slug = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const positiveId = /^[1-9]\d{0,15}$/;
const githubRepo = /^(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100}$/;
const sha = /^[a-f\d]{40}$/i;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const ref = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,149}$/;
const field = (value, pattern, label) => {
  if (typeof value !== 'string' || !pattern.test(value.trim())) throw new Error(`Enter a valid ${label}.`);
  return value.trim();
};
export const canonicalUuid = value => typeof value === 'string' && uuid.test(value.replace(/^\{(.*)\}$/, '$1'))
  ? value.replace(/^\{(.*)\}$/, '$1').toLowerCase() : null;

export function validateReleasePolicy(value) {
  const label = /^[^\r\n\u0000-\u001f]{1,100}$/;
  const provider = value?.provider ?? 'bitbucket';
  if (!['bitbucket', 'github'].includes(provider)) throw new Error('Choose a supported CI provider.');
  const github = provider === 'github';
  const repoUuid = canonicalUuid(value?.repoUuid);
  const minTests = github ? null : Number(value?.minTests);
  const maxAgeHours = Number(value?.maxAgeHours);
  if (!Number.isSafeInteger(maxAgeHours) || maxAgeHours < 1 || maxAgeHours > 168) {
    throw new Error('Enter an evidence age limit of 1–168 hours.');
  }
  if (!github && (!repoUuid || !Number.isSafeInteger(minTests) || minTests < 1 || minTests > 100000)) {
    throw new Error('Enter the repository UUID, at least one passing test, and an evidence age limit of 1–168 hours.');
  }
  const branch = field(value.branch, ref, github ? 'GitHub branch' : 'Bitbucket branch');
  if (branch.includes('..') || branch.endsWith('/') || branch.includes('//')) throw new Error('Enter a valid release branch.');
  const pactMode = value.pactMode ?? 'off';
  if (!['off', 'advisory', 'required'].includes(pactMode)) throw new Error('Choose a supported Pact compatibility mode.');
  const passportEnabled = value.passportEnabled === true;
  if (github && !passportEnabled && value.buildKey) throw new Error('GitHub uses the build signing key with Release Passport.');
  const trust = passportEnabled ? {
    buildKey: validatePublicKey(value.buildKey),
    deploymentKey: validatePublicKey(value.deploymentKey),
    rolloutKey: validatePublicKey(value.rolloutKey)
  } : (value.buildKey === undefined || value.buildKey === '' ? null : { buildKey: validatePublicKey(value.buildKey) });
  if (passportEnabled && new Set(Object.values(trust)).size !== 3) throw new Error('Use separate signing keys for build, deployment and rollout.');
  return {
    workspace: field(value.workspace, slug, 'workspace slug'),
    repository: field(value.repository, github ? githubRepo : slug, 'repository slug'),
    ...(github ? {
      provider,
      githubRepoId: field(value.githubRepoId, positiveId, 'GitHub repository ID'),
      githubJobName: field(value.githubJobName, label, 'GitHub job name')
    } : { repoUuid }),
    branch, minTests, maxAgeHours,
    environment: field(value.environment, label, 'release environment'),
    selector: field(value.selector, github ? positiveId : label, github ? 'GitHub workflow ID' : 'custom pipeline name'),
    stepName: field(value.stepName, label, 'CI test step name'),
    ...(!github ? { configSource: field(value.configSource, /^[a-zA-Z][a-zA-Z0-9_-]{0,59}$/, 'Bitbucket repository configuration source') } : {}),
    requireConsumerReview: value.requireConsumerReview === true,
    pactMode, pactEnvironment: pactMode === 'off' ? '' : field(value.pactEnvironment, label, 'Pact environment name'),
    passportEnabled, ...(trust ?? {})
  };
}

export function validateReleaseTarget(value, provider = 'bitbucket') {
  if (provider === 'github') {
    return {
      provider,
      commit: field(value?.commit, sha, 'full commit SHA').toLowerCase(),
      runId: field(value?.runId, positiveId, 'GitHub Actions run ID'),
      stepId: field(value?.stepId, positiveId, 'GitHub Actions job ID'),
      ...(value?.pullRequest ? { pullRequest: field(value.pullRequest, positiveId, 'GitHub pull request number') } : {})
    };
  }
  const runId = canonicalUuid(value?.runId);
  const stepId = canonicalUuid(value?.stepId);
  if (!runId || !stepId) throw new Error('Enter the Bitbucket pipeline and step UUIDs.');
  return { commit: field(value.commit, sha, 'full commit SHA').toLowerCase(), runId, stepId };
}

export function bitbucketReportRecovery(policy, target, run, step, status) {
  if (status !== 404) return null;
  const buildNumber = run?.build_number;
  const identified = Number.isSafeInteger(buildNumber) && buildNumber > 0 &&
    canonicalUuid(run?.uuid) === target.runId && canonicalUuid(run?.repository?.uuid) === policy.repoUuid &&
    canonicalUuid(step?.uuid) === target.stepId;
  const link = identified
    ? 'https://bitbucket.org/' + policy.workspace + '/' + policy.repository + '/pipelines/results/' +
      buildNumber + '/steps/' + encodeURIComponent('{' + target.stepId + '}')
    : null;
  return { message: 'Bitbucket test report returned 404.', link };
}

export function assessPipeline({ policy, target, branch, run, step, report, now }) {
  const reasons = [];
  let failed = false;
  const add = (problem, definite = false) => { reasons.push(problem); failed ||= definite; };
  const hash = branch?.target?.hash;
  const head = typeof hash === 'string' ? hash.toLowerCase() : null;
  if (branch?.name !== policy.branch || typeof head !== 'string' || !sha.test(head)) add('The configured branch head is unavailable.');
  else if (head !== target.commit) add('The branch moved. Set a new release target and collect fresh test evidence.', true);
  if (canonicalUuid(run?.uuid) !== target.runId || canonicalUuid(run?.repository?.uuid) !== policy.repoUuid) {
    add('The pipeline identity or repository could not be verified.');
  } else {
    const commit = run.target?.commit?.hash;
    if (typeof commit !== 'string' || !sha.test(commit)) add('Bitbucket did not return the pipeline commit.');
    else if (commit.toLowerCase() !== target.commit) add('The pipeline ran against a different commit.', true);
    if (run.target?.selector?.type !== 'custom' || run.target?.selector?.pattern !== policy.selector) {
      add('The run did not identify the custom pipeline configured for this environment.', true);
    }
    const sources = run.configuration_sources;
    if (!Array.isArray(sources) || sources.length !== 1 || sources[0]?.source !== policy.configSource ||
        typeof sources[0]?.uri !== 'string' || !/(?:^|\/)bitbucket-pipelines\.yml$/.test(sources[0].uri) ||
        /on[ _-]?demand|inline/i.test(sources[0].source)) {
      add('The run could not be tied to the repository pipeline configuration.');
    }
    if (run.state?.name !== 'COMPLETED') add('The pipeline has not completed.');
    else if (run.state?.result?.name !== 'SUCCESSFUL') add('The completed pipeline was not successful.', true);
  }
  if (canonicalUuid(step?.uuid) !== target.stepId || typeof step?.name !== 'string') {
    add('Bitbucket did not identify the configured test step.');
  } else {
    if (step.name !== policy.stepName) add('The selected step does not match the policy test step.', true);
    if (step.state?.name !== 'COMPLETED') add('The test step has not completed.');
    else if (step.state?.result?.name !== 'SUCCESSFUL') add('The completed test step was not successful.', true);
  }
  const at = Date.parse(step?.completed_on);
  if (!Number.isFinite(at) || !Number.isFinite(now) || at > now) add('The test completion time is unavailable or invalid.');
  else if (now - at > policy.maxAgeHours * 3600000) add('The test evidence has expired.', true);
  const counts = { total: report?.number_of_test_cases, failed: report?.number_of_failed_test_cases,
    passed: report?.number_of_successful_test_cases };
  const validCounts = Object.values(counts).every(value => Number.isSafeInteger(value) && value >= 0) &&
    counts.passed + counts.failed <= counts.total;
  if (!validCounts) {
    add('Bitbucket did not return valid test counts.');
  } else if (counts.failed > 0 || counts.passed < policy.minTests) {
    add('Tests failed or too few tests passed for this policy.', true);
  }
  return { status: failed ? 'blocked' : reasons.length ? 'unknown' : 'ready', reasons,
    counts: validCounts ? counts : null,
    completedAt: Number.isFinite(at) ? new Date(at).toISOString() : null,
    buildNumber: Number.isSafeInteger(run?.build_number) && run.build_number > 0 ? run.build_number : null };
}

export function approvalDenial({ actor, targetAuthor, ownership }) {
  if (actor && ownership?.acknowledged?.includes(actor)) return 'You acknowledged ownership of this change.';
  if (actor && actor === targetAuthor) return 'You saved the release target for this candidate.';
  if (ownership?.available === false) return 'Could not verify ownership acknowledgement history. Refresh the review before approving.';
  if (actor && !ownership?.acknowledged?.length && ownership?.assignee === actor) return 'You are recorded as the owner of this change.';
  return null;
}

export function canApproveRelease(review) {
  const { state, priorApproval, approvers, actor } = review;
  return state === 'ready' && !priorApproval && Boolean(actor) && approvers.includes(actor) && !approvalDenial(review);
}

export async function submitSnapshotApproval(review, expectedDigest, writeApproval) {
  if (review.approvalDenial) return { status: 'denied', reason: review.approvalDenial };
  if (!review.canApprove || !review.digest || review.digest !== expectedDigest) {
    return { status: 'denied', reason: 'Readiness or approvals changed. Load a fresh review.' };
  }
  return writeApproval();
}
import { validatePublicKey } from './signed-evidence.js';

