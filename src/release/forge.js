import { computeVerdict, currentRecordedApproval, evidenceDeadline, recordedApprovalStatus } from './verdict.js';
import { currentOwnerAccountId, releaseOwnership, withOwnershipLock } from '../actions/acknowledgement.js';
import {editSnapshot} from '../backend/edit-catalog.js';
import { createHash, randomUUID } from 'node:crypto';
import api, { getAppContext, route } from '@forge/api';
import {evidenceGenerations} from './review-events.js';
import { kvs, WhereConditions } from '@forge/kvs';
import { approvalDenial, resolveApprovalEligibility, assessPipeline, bitbucketReportRecovery, submitSnapshotApproval, canApproveRelease, canonicalUuid, validateReleasePolicy, validateReleaseTarget } from './policy.js';
import { checkGitHubConnection, githubClient, githubCredential, githubFetch, githubRepositoryPath, readGitHubEvidence } from './github.js';
import { bindGitHubApp } from './github-app.js';
import { validateChecklist } from '../evidence/readiness.js';
import { consumerCandidates } from '../dashboard/project-report.js';
import { validateTemplate } from '../config/template.js';
import { readPactCompatibility } from './pact-forge.js';
import { publicKeyForPrivate, signEvidence, validateBuild, validateSubject, verifyEvidence } from './signed-evidence.js';

const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
const id = value => /^\d{1,20}$/.test(String(value ?? ''));
const buildSigner = policy => policy?.buildKey ? createHash('sha256').update(policy.buildKey).digest('hex') : null;
const fingerprint = input => createHash('sha256').update(JSON.stringify(input)).digest('hex');
const targetKey = issueId => `cl-release-target:${issueId}`;
export const approvalPrefix = issueId => `cl-release-approval:${issueId}:`;
const ref = value => encodeURIComponent(value);

async function jira(path) {
  const response = await api.asUser().requestJira(path, { headers });
  if (!response.ok) throw new Error(`Jira could not return the requested data (HTTP ${response.status}).`);
  return response.json();
}
function projectIdFrom(context) {
  const projectId = context?.extension?.project?.id;
  if (!context?.accountId || !id(projectId)) throw new Error('Open ChangeLens from a Jira project.');
  return String(projectId);
}
export async function readPolicy(projectId, client = api.asUser()) {
  const response = await client.requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-release-policy-v1`, { headers });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Could not read the Jira release policy.');
  const saved = (await response.json()).value;
  return { ...validateReleasePolicy(saved), revision: canonicalUuid(saved.revision) };
}
export async function hasReleasePolicy(projectId) {
  return Boolean(await readPolicy(projectId));
}
async function requiredChecks(projectId) {
  const response = await api.asUser().requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-checklist-template-v1`, { headers });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error('Could not read the required Jira checklist template.');
  return validateTemplate((await response.json()).value).checks;
}
export async function getReleasePolicy({ context }) {
  return { policy: await readPolicy(projectIdFrom(context)), oauthEnabled: process.env.CL_BITBUCKET_ENABLED === 'true' };
}
export async function saveReleasePolicy({ context, payload }) {
  const projectId = projectIdFrom(context);
  const policy = validateReleasePolicy(payload);
  const previous = await readPolicy(projectId);
  const response = await api.asUser().requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-release-policy-v1`, {
    method: 'PUT', headers, body: JSON.stringify({ ...policy, revision: randomUUID() })
  });
  if (!response.ok) throw new Error('Jira rejected the release policy. Project administrator permission is required.');
  return { saved: true, [editSnapshot]:{before:previous && validateReleasePolicy(previous),after:policy} };
}
async function bitbucket(interactive = true) {
  if (process.env.CL_BITBUCKET_ENABLED !== 'true') return null;
  const account = api.asUser().withProvider('changelens-bitbucket', 'bitbucket-cloud-api');
  if (!(await account.hasCredentials())) {
    if (!interactive) return null;
    await account.requestCredentials();
  }
  return async path => {
    let response;
    try { response = await account.fetch(path, { method: 'GET', headers: { Accept: 'application/json' }, redirect: 'error' }); }
    catch (error) {
      if (error?.name === 'NEEDS_AUTHENTICATION_ERR') throw error;
      return { status: 'unavailable', data: null };
    }
    if (!response.ok) return { status: response.status, data: null };
    try { return { status: response.status, data: await response.json() }; }
    catch { return { status: response.status, data: null }; }
  };
}
const root = policy => `/2.0/repositories/${policy.workspace}/${policy.repository}`;
const installation = () => getAppContext().installationAri.installationId;
function releaseSubject(ctx, target) {
  return validateSubject({
    installationId: installation(), projectId: ctx.projectId, issueKey: ctx.issue.key,
    ...(ctx.policy.provider === 'github' ? { provider: 'github', repoId: ctx.policy.githubRepoId } : { repoUuid: ctx.policy.repoUuid }),
    runId: target.runId, commit: target.commit,
    artifact: target.artifact, environment: ctx.policy.environment
  });
}
export async function saveGitHubAppConnection({ context, payload }) {
  const project = projectIdFrom(context);
  const policy = await readPolicy(project);
  if (policy?.provider !== 'github') return { status: 'unavailable', message: 'Save the GitHub Actions release policy first.' };
  return bindGitHubApp(project, policy, payload,
    token => checkGitHubConnection(githubFetch(token), policy));
}

export async function saveGitHubCredential({ context, payload }) {
  const projectId = projectIdFrom(context);
  const policy = await readPolicy(projectId);
  if (policy?.provider !== 'github') return {
    status: 'unavailable', message: 'Save a GitHub Actions release policy for this project first.'
  };
  return githubCredential(projectId, policy, payload.token);
}
export async function checkReleaseConnection({ context, payload = {} }) {
  const policy = await readPolicy(projectIdFrom(context));
  if (!policy) return { status: 'unavailable', message: 'Save the project release policy first.' };
  if (payload.provider && policy.provider !== payload.provider) return {
    status: 'unavailable', message: 'The saved project policy uses ' +
      (policy.provider === 'github' ? 'GitHub Actions' : 'Bitbucket Pipelines') + '. Select the matching provider in the release policy.'
  };
  if (policy.provider === 'github') {
    return {...await checkGitHubConnection(await githubClient(installation(), projectIdFrom(context), policy), policy),provider:'github'};
  }
  const fetch = await bitbucket();
  if (!fetch) return { provider:'bitbucket', status: 'unavailable', message: 'A Forge administrator must enable Bitbucket OAuth.' };
  const base = root(policy);
  const [repo, branch, pipelines] = await Promise.all([
    fetch(base), fetch(`${base}/refs/branches/${ref(policy.branch)}`), fetch(`${base}/pipelines/?pagelen=1`)
  ]);
  if (canonicalUuid(repo.data?.uuid) !== policy.repoUuid) {
    return { provider:'bitbucket', status: 'unavailable', reason:[401,403].includes(repo.status)?'access-denied':'check-required', message: `Repository access or UUID could not be verified (HTTP ${repo.status}).` };
  }
  if (branch.data?.name !== policy.branch) return { provider:'bitbucket', status: 'unavailable', reason:[401,403].includes(branch.status)?'access-denied':'check-required', message: `Check the configured branch (HTTP ${branch.status}).` };
  if (!Array.isArray(pipelines.data?.values)) return { provider:'bitbucket', status: 'unavailable', reason:[401,403].includes(pipelines.status)?'access-denied':'check-required', message: `Check Bitbucket Pipelines read permission (HTTP ${pipelines.status}).` };
  return { provider:'bitbucket', status: 'connected', message: 'Repository, branch and Pipelines access verified for your Bitbucket account.' };
}

async function releaseContext(context, loadWorkflow) {
  const issueId = context?.extension?.issue?.id;
  const user = context?.accountId;
  if (!id(issueId) || !user) throw new Error('Open ChangeLens from a Jira issue.');
  const issue = await jira(route`/rest/api/3/issue/${issueId}?fields=project,assignee,issuelinks`);
  const projectId = String(issue.fields?.project?.id ?? '');
  if (!id(projectId) || String(issue.id) !== String(issueId)) throw new Error('Could not verify the Jira issue.');
  const [policy, workflow] = await Promise.all([readPolicy(projectId), loadWorkflow(projectId)]);
  return { issue, issueId: String(issueId), projectId, user, policy, approvers: workflow.approvers,
    assignee: issue.fields?.assignee?.accountId ?? null, owner: issue.fields?.assignee?.displayName ?? null };
}

export async function saveReleaseTarget({ context, payload }, loadWorkflow) {
  const ctx = await releaseContext(context, loadWorkflow);
  if (!ctx.policy) throw new Error('Set the project release policy first.');
  if (ctx.user !== ctx.assignee && !ctx.approvers.includes(ctx.user)) throw new Error('Only the Jira assignee or a project approver can set the release target.');
  const target = validateReleaseTarget(payload, ctx.policy.provider);
  if (ctx.policy.passportEnabled) {
    target.artifact = typeof payload.artifact === 'string' ? payload.artifact.trim() : '';
    const subject = releaseSubject(ctx, target);
    const attestation = typeof payload.buildAttestation === 'string' ? payload.buildAttestation.trim() : '';
    validateBuild(verifyEvidence(attestation, ctx.policy.buildKey), subject, ctx.policy.maxAgeHours);
    target.buildAttestation = attestation;
  }
  const previous = await kvs.get(targetKey(ctx.issueId));
  const fields = value => [value?.commit, value?.runId, value?.stepId, value?.artifact || '', ...(value?.provider === 'github' ? [value.provider, value.pullRequest || ''] : [])];
  await kvs.set(targetKey(ctx.issueId), { ...target, revision: randomUUID(), author: ctx.user, projectId: ctx.projectId });
  return { saved: true, [editSnapshot]:{before:fields(previous),after:fields(target)} };
}

function assessArtifact(ctx, target) {
  if (!ctx.policy.passportEnabled) return { status: 'disabled' };
  try {
    const evidence = validateBuild(verifyEvidence(target.buildAttestation, ctx.policy.buildKey), releaseSubject(ctx, target), ctx.policy.maxAgeHours);
    return { status: 'ready', ...evidence, attestationHash: fingerprint(target.buildAttestation) };
  } catch {
    return { status: 'unknown', reason: 'Provide a current signed build attestation for this artifact, commit, repository, run and environment.' };
  }
}

async function readEvidence(policy, target, interactive) {
  const fetch = await bitbucket(interactive);
  if (!fetch) return { status: 'unknown', reasons: [interactive ? 'A Forge administrator must enable Bitbucket OAuth.' : 'Bitbucket CI coverage is unavailable. Check the Bitbucket connection in Jira.'] };
  const base = root(policy);
  const runPath = `${base}/pipelines/${ref('{' + target.runId + '}')}`;
  const stepPath = `${runPath}/steps/${ref('{' + target.stepId + '}')}`;
  const [branch, run, step, report] = await Promise.all([
    fetch(`${base}/refs/branches/${ref(policy.branch)}`), fetch(runPath), fetch(stepPath), fetch(`${stepPath}/test_reports`)
  ]);
  if ([branch, run, step, report].some(item => !item.data)) {
    const recovery = bitbucketReportRecovery(policy, target, run.data, step.data, report.status);
    if (recovery) return { status: 'unknown', reasons: [recovery.message], recovery };
    return { status: 'unknown', reasons: [`Bitbucket evidence unavailable. Check access and run IDs (branch ${branch.status}, run ${run.status}, step ${step.status}, report ${report.status}).`] };
  }
  const assessment = assessPipeline({ policy, target, branch: branch.data, run: run.data,
    step: step.data, report: report.data, now: Date.now() });
  return { ...assessment, link: assessment.buildNumber
    ? `https://bitbucket.org/${policy.workspace}/${policy.repository}/pipelines/results/${assessment.buildNumber}` : null };
}

async function readConsumers(ctx, loadChecklist) {
  const candidates = consumerCandidates(ctx.issue);
  if (!candidates || candidates.length > 8) return { status: 'unknown', reason: 'Consumer coverage exceeds the eight-link cap or could not be loaded.', rows: [] };
  const rows = await Promise.all(candidates.map(async ({ key }) => {
    try {
      const issue = await jira(route`/rest/api/3/issue/${key}?fields=assignee`);
      if (!id(issue.id)) return { key, state: 'unknown' };
      const mapping = await kvs.get(`cl-consumer:${ctx.issueId}:${issue.id}`);
      const owner = issue.fields?.assignee?.displayName ?? null;
      if (mapping?.state === 'not-affected') return { key, state: 'not-affected', reviewedAt: mapping.at, owner };
      if (mapping?.state !== 'confirmed') return { key, state: 'unreviewed', owner };
      const checklist = await loadChecklist(key);
      const state = checklist.status === 'found' ? validateChecklist(checklist).result.status : 'unknown';
      return { key, state, checklistId: checklist.commentId ?? null, reviewedAt: mapping.at, owner,
        pacticipant: typeof mapping.pacticipant === 'string' ? mapping.pacticipant : null };
    } catch { return { key, state: 'unknown' }; }
  }));
  const status = rows.some(row => row.state === 'blocked') ? 'blocked' :
    rows.some(row => row.state === 'unknown' || (ctx.policy.requireConsumerReview && row.state === 'unreviewed')) ? 'unknown' : 'ready';
  return { status, rows };
}

async function evaluate(ctx, loadChecklist, { readOnly = false } = {}) {
  const target = await kvs.get(targetKey(ctx.issueId));
  const canEdit = ctx.user === ctx.assignee || ctx.approvers.includes(ctx.user);
  if (!ctx.policy || target?.projectId !== ctx.projectId || target.provider !== ctx.policy.provider) {
    return { status: 'unknown', canEdit, target: null, passportEnabled: ctx.policy?.passportEnabled === true, reasons: [ctx.policy ? 'Set the release target.' : 'A project admin must configure the release policy.'] };
  }
  const data = validateReleaseTarget(target, ctx.policy.provider);
  const artifact = assessArtifact(ctx, target);
  const [ci, checklist, consumers, required, pact, ownership] = await Promise.all([
    ctx.policy.provider === 'github'
      ? githubClient(installation(), ctx.projectId, ctx.policy).then(fetch => readGitHubEvidence(fetch, ctx.policy, data, ctx.issue.key))
      : readEvidence(ctx.policy, data, !readOnly),
    loadChecklist(ctx.issue.key).catch(() => ({ status: 'unavailable' })),
    readConsumers(ctx, loadChecklist), requiredChecks(ctx.projectId), readPactCompatibility(ctx, data.commit),
    releaseOwnership(ctx.issueId, ctx.assignee, ctx.user)
  ]);
  const pairs = new Map();
  for (const row of consumers.rows) {
    if (!row.pacticipant) continue;
    pairs.set(row.pacticipant, pairs.has(row.pacticipant) ? null : row);
  }
  const pactView = { ...pact, rows: pact.rows.map(row => {
    const mapped = row.relationship === 'consumer' ? pairs.get(row.name) : null;
    return { ...row, issueKey: mapped?.key ?? null, owner: mapped?.owner ?? null };
  }) };
  const assessment = checklist.status === 'found' ? validateChecklist(checklist) : null;
  const matchesTarget = assessment?.target.revision.toLowerCase() === data.commit &&
    assessment?.target.environment.toLowerCase() === ctx.policy.environment.toLowerCase();
  const checks = { status: assessment ? (matchesTarget ? assessment.result.status : 'blocked') : 'unknown',
    commentId: checklist.commentId ?? null, total: assessment?.checks.length ?? 0,
    reasons: assessment ? (matchesTarget ? assessment.result.reasons : [{ code: 'checklist-target-mismatch' }]) : [{ code: 'checklist-missing-or-unreadable' }] };
  const available = new Set(assessment?.checks.map(check => check.name.trim().toLowerCase()) ?? []);
  const missing = required.filter(name => !available.has(name.trim().toLowerCase()));
  if (!required.length || missing.length) {
    if (checks.status === 'ready') checks.status = 'unknown';
    checks.reasons.push(...(!required.length ? [{ code: 'configure-required-project-checklist' }] :
      missing.map(name => ({ code: 'missing-required-check', name }))));
  }
  const reasons = ctx.assignee || ownership.acknowledged?.length ? [] : ['Assign a release owner in Jira before approval.'];
  const states = [ci.status, checks.status, consumers.status, ...(reasons.length ? ['unknown'] : []),
    ...(pact.mode === 'required' ? [pact.status] : []), ...(ctx.policy.passportEnabled ? [artifact.status] : [])];
  const approvalBlockers = [
    ...reasons.map(message => ({ code: 'release-context', checkId: null, message })),
    ...[['ci', ci], ['checklist', checks], ['consumers', consumers],
      ...(pact.mode === 'required' ? [['compatibility', pact]] : []),
      ...(ctx.policy.passportEnabled ? [['artifact', artifact]] : [])
    ].flatMap(([area, item]) => item.status === 'ready' ? [] :
      (item.reasons?.length ? item.reasons : [item.reason ?? item.message ?? area + ' evidence unavailable'])
        .map(reason => typeof reason === 'string' ? { code: area, checkId: null, message: reason } :
          { code: reason.code, checkId: reason.checkId ?? null, message: reason.name ?? reason.code }))
  ];
  const status = computeVerdict({ releaseStates: states, blockers: approvalBlockers }, ctx.policy).readiness;
  const policyVersion = fingerprint({ policy: ctx.policy, approvers: [...ctx.approvers].sort(), required });
  const snapshot = { issueKey: ctx.issue.key, projectId: ctx.projectId, target: data, targetRevision: target.revision,
    ownerAccountId: ctx.assignee,
    environment: ctx.policy.environment, policyVersion, policy: ctx.policy, required, ci, checks, consumers, pact: pactView, artifact };
  const changes=await evidenceGenerations([ctx.issue.key,...consumers.rows.filter(row=>row.state!=='unknown').map(row=>row.key)], { subscribe: !readOnly });
  if(changes.length)snapshot.jiraEvidenceChanges=changes;
  const digest = fingerprint(snapshot);
  const storedApproval = await kvs.get(approvalPrefix(ctx.issueId) + digest);
  const approval = currentRecordedApproval({ storedApproval, digest, fingerprint,
    approvers: ctx.approvers, targetAuthor: target.author, ownership });
  const history = storedApproval ? null : await kvs.query().where('key', WhereConditions.beginsWith(approvalPrefix(ctx.issueId))).limit(5).getMany()
    .catch(() => null);
  const approvalGate = { state: status, priorApproval: storedApproval, approvers: ctx.approvers, actor: ctx.user, targetAuthor: target.author, ownership };
  const previousApproval = history?.results.some(item => item.value?.snapshot?.projectId === ctx.projectId);
  const approvalStatus = recordedApprovalStatus({ approval, storedApproval, previousApproval, history });
  return { status, canEdit, target: { ...data, artifact: target.artifact ?? '' }, environment: ctx.policy.environment, owner: ctx.owner, policyVersion,
    passportEnabled: ctx.policy.passportEnabled, artifact, digest, reasons, ci, checks, consumers, pact: pactView,
    canApprove: canApproveRelease(approvalGate),
    approvalEligibility: resolveApprovalEligibility(approvalGate),
    approvalBlockers,
    approvalDenial: status === 'ready' ? approvalDenial(approvalGate) : null,
    approval: approval ? { at: approval.at, actor: approval.actor } : null,
    canIssuePassport: status === 'ready' && artifact.status === 'ready' && approval?.actor === ctx.user && ctx.approvers.includes(ctx.user),
    approvalStatus, priorApproval: Boolean(previousApproval), snapshot };
}

export async function issueReleasePassport({ context, payload }, loadWorkflow, loadChecklist) {
  const ctx = await releaseContext(context, loadWorkflow);
  const result = await evaluate(ctx, loadChecklist);
  if (!ctx.approvers.includes(ctx.user) || result.approval?.actor !== ctx.user ||
      result.digest !== payload?.digest || result.status !== 'ready' || result.artifact?.status !== 'ready') {
    throw new Error('Only the original approver can issue a passport for their current approved artifact.');
  }
  const config = process.env;
  if (config.CL_PASSPORT_INSTALLATION_ID !== installation() || config.CL_PASSPORT_PROJECT_ID !== ctx.projectId ||
      !config.CL_PASSPORT_SIGNING_KEY || !config.CL_PASSPORT_PUBLIC_KEY ||
      [ctx.policy.buildKey, ctx.policy.deploymentKey, ctx.policy.rolloutKey].includes(config.CL_PASSPORT_PUBLIC_KEY) ||
      publicKeyForPrivate(config.CL_PASSPORT_SIGNING_KEY) !== config.CL_PASSPORT_PUBLIC_KEY) {
    throw new Error('The release passport signing keys are not configured or do not match.');
  }
  const now = Date.now();
  const expiry = Math.min(now + 10 * 60000, evidenceDeadline(Date.parse(result.artifact.builtAt), ctx.policy.maxAgeHours),
    evidenceDeadline(Date.parse(result.ci.completedAt), ctx.policy.maxAgeHours));
  if (!Number.isFinite(expiry) || expiry <= now) throw new Error('Build or CI evidence has expired. Refresh the release evidence.');
  const expiresAt = new Date(expiry).toISOString();
  const passport = signEvidence({ kind: 'passport', subject: result.artifact.subject, approval: result.digest,
    policy: result.policyVersion, issuedAt: new Date(now).toISOString(), expiresAt }, config.CL_PASSPORT_SIGNING_KEY);
  return { passport, expiresAt };
}

export async function currentProofTarget(projectId, issueId) {
  const [policy, target] = await Promise.all([readPolicy(projectId), kvs.get(targetKey(issueId))]);
  if (!policy || policy.provider === 'github' || target?.projectId !== projectId || target.provider) return null;
  return {target: validateReleaseTarget(target), repoUuid: policy.repoUuid, environment: policy.environment, signer: buildSigner(policy), maxAgeHours:policy.maxAgeHours};
}

export async function recordEvidenceReviewStart({ context }, loadWorkflow) {
  const ctx = await releaseContext(context, loadWorkflow);
  const target = await kvs.get(targetKey(ctx.issueId));
  if (target?.projectId !== ctx.projectId || !target.revision || !/^[a-f0-9]{40}$/.test(target.commit ?? '')) {
    throw new Error('Save a release target before starting an evidence review.');
  }
  const key = 'cl-evidence-review-start:' + ctx.issueId + ':' + target.revision;
  const event = { issueKey: ctx.issue.key, candidate: target.commit, at: new Date().toISOString() };
  try {
    await kvs.set(key, event, { keyPolicy: 'FAIL_IF_EXISTS' });
    return event;
  } catch (error) {
    const existing = await kvs.get(key);
    if (!existing) throw error;
    return existing;
  }
}

export async function getReleaseReadiness({ context }, loadWorkflow, loadChecklist, options) {
  const ctx = await releaseContext(context, loadWorkflow);
  const result = await evaluate(ctx, loadChecklist, options);
  const { snapshot, ...view } = result;
  return { ...view, provider: ctx.policy?.provider ?? 'bitbucket', signer: buildSigner(ctx.policy), repoUuid: ctx.policy?.repoUuid ?? null, maxAgeHours: ctx.policy?.maxAgeHours ?? null };
}
export async function approveReleaseSnapshot({ context, payload }, loadWorkflow, loadChecklist) {
  const ctx = await releaseContext(context, loadWorkflow);
  const result = await evaluate(ctx, loadChecklist, { readOnly: true });
  return submitSnapshotApproval(result, payload?.digest, () => withOwnershipLock(ctx.issueId, async () => {
    // CI reads may outlast an acknowledgement in another tab. Recheck while
    // acknowledgement writes for this issue are serialized.
    const [assignee, target] = await Promise.all([
      currentOwnerAccountId(context), kvs.get(targetKey(ctx.issueId))
    ]);
    if (target?.revision !== result.snapshot.targetRevision || target?.projectId !== ctx.projectId) {
      return { status: 'denied', reason: 'The release target changed. Load a fresh review.' };
    }
    const ownership = await releaseOwnership(ctx.issueId, assignee, ctx.user);
    const eligibility = resolveApprovalEligibility({ actor: ctx.user, targetAuthor: target.author, ownership, approvers: ctx.approvers });
    if (!eligibility.eligible) return { status: 'denied', code: 'NOT_ELIGIBLE', reason: eligibility.reason };
    if (assignee !== result.snapshot.ownerAccountId) {
      return { status: 'denied', reason: 'The Jira assignee changed. Load a fresh review.' };
    }
    const approval = { at: new Date().toISOString(), actor: ctx.user, snapshot: result.snapshot };
    await kvs.set(approvalPrefix(ctx.issueId) + result.digest, approval, { keyPolicy: 'FAIL_IF_EXISTS' });
    return { at: approval.at };
  }));
}
export async function exportReleaseApprovals({ context }, loadWorkflow) {
  const ctx = await releaseContext(context, loadWorkflow);
  const result = await kvs.query().where('key', WhereConditions.beginsWith(approvalPrefix(ctx.issueId))).limit(20).getMany();
  const records = result.results.map(item => item.value).filter(value =>
    value.actor === ctx.user && value.snapshot.projectId === ctx.projectId);
  const rows = [];
  const checked = new Map();
  const onlyBitbucket = records.length > 0 && records.every(row => row.snapshot.policy.provider !== 'github');
  let bitbucketFetch;
  // Archive access is limited to the original approver. Recheck each linked issue before exporting it.
  for (const row of records) {
    const policy = validateReleasePolicy(row.snapshot.policy);
    if (policy.provider === 'github') {
      const path = githubRepositoryPath(policy);
      const cacheKey = path + '/' + policy.githubRepoId;
      if (!checked.has(cacheKey)) {
        const fetch = await githubClient(installation(), ctx.projectId, policy);
        checked.set(cacheKey, fetch ? String((await fetch(path)).data?.id) : null);
      }
      if (checked.get(cacheKey) !== policy.githubRepoId) continue;
    } else {
      if (bitbucketFetch === undefined) bitbucketFetch = await bitbucket();
      if (!bitbucketFetch) {
        if (onlyBitbucket) throw new Error('Reconnect Bitbucket to export approvals.');
        continue;
      }
      const path = root(policy);
      if (!checked.has(path)) checked.set(path, canonicalUuid((await bitbucketFetch(path)).data?.uuid));
      if (checked.get(path) !== policy.repoUuid) continue;
    }
    rows.push(row);
    const safeConsumers = [];
    for (const { key, ...item } of row.snapshot.consumers.rows) {
      try { await jira(route`/rest/api/3/issue/${key}?fields=summary`); safeConsumers.push({ key, ...item }); }
      catch { safeConsumers.push({ state: 'unavailable' }); }
    }
    row.snapshot.consumers = { ...row.snapshot.consumers, rows: safeConsumers };
    if (row.snapshot.pact) {
      const { rows: _contractRows, ...pactSummary } = row.snapshot.pact;
      row.snapshot.pact = pactSummary;
    }
    // External run links are available on current live evidence only.
    row.snapshot.ci = { ...row.snapshot.ci, link: null, ...(row.snapshot.ci.provider === 'github' ? { pullRequestLink: null } : {}) };
  }
  return { version: 1, rows, partial: Boolean(result.nextCursor) || rows.length < records.length };
}
