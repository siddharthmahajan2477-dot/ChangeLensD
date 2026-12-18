import { journal, requestDigest } from '../backend/review-journal.js';
import { acquireLease } from '../backend/storage-lease.js';
import { persistDeploymentOutcome } from './deployment-store.js';
import { createHash } from 'node:crypto';
import api, { getAppContext, route, webTrigger } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { approvalPrefix, readPolicy } from './forge.js';
import { checkDeploymentPassport, sameSubject, validateOutcome, verifyEvidence } from './signed-evidence.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const eventsPrefix = issueId => `cl-release-outcome:${issueId}:`;
const installation = () => getAppContext().installationAri.installationId;
const id = value => /^\d{1,20}$/.test(String(value ?? ''));
const accept = { outputKey: 'accepted' };
const deny = { outputKey: 'invalid' };
const unavailable = { outputKey: 'unavailable' };

function readSignedOutcome(token, policy) {
  for (const [kind, key] of [['deployment', policy.deploymentKey], ['rollout', policy.rolloutKey]]) {
    try {
      const statement = verifyEvidence(token, key);
      if (statement.kind === kind) return statement;
    } catch { /* Each signing key is allowed exactly one evidence kind. */ }
  }
  return null;
}
async function persistOnce(key, value) {
  try {
    await kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
    return true;
  } catch (error) {
    const recorded = await kvs.get(key);
    if (!recorded) throw error;
    return hash(recorded) === hash(value);
  }
}

export async function getArgoConnectionSetup({ context }) {
  const projectId = String(context.extension.project.id);
  const env = process.env;
  if (projectId !== env.CL_PASSPORT_PROJECT_ID || env.CL_PASSPORT_INSTALLATION_ID !== installation() ||
      !env.CL_PASSPORT_PUBLIC_KEY) {
    return { message: 'The signed outcome receiver is not enabled for this project and installation.' };
  }
  const policy = await readPolicy(projectId);
  if (!policy?.passportEnabled || !policy.rolloutKey ||
      [policy.buildKey, policy.deploymentKey, policy.rolloutKey].includes(env.CL_PASSPORT_PUBLIC_KEY)) {
    return { message: 'Save the Release Passport policy and a separate rollout signing public key first.' };
  }
  return {
    url: await webTrigger.getUrl('cl-release-outcome'),
    message: 'The signed outcome receiver is configured. Verify it by checking the Jira issue after sending a signed rollout receipt.'
  };
}

export async function receiveReleaseOutcome(request) {
  const env = process.env;
  const projectId = env.CL_PASSPORT_PROJECT_ID;
  if (!id(projectId) || env.CL_PASSPORT_INSTALLATION_ID !== installation() || !env.CL_PASSPORT_PUBLIC_KEY) return unavailable;
  if (request?.method !== 'POST' || typeof request.body !== 'string' || request.body.length > 12000) return deny;
  const client = api.asApp();
  try {
    const policy = await readPolicy(projectId, client);
    if (!policy?.passportEnabled || [policy.buildKey, policy.deploymentKey, policy.rolloutKey].includes(env.CL_PASSPORT_PUBLIC_KEY)) return unavailable;
    const signed = readSignedOutcome(request.body.trim(), policy);
    if (!signed) return deny;
    let event;
    try { event = validateOutcome(signed); } catch { return deny; }
    if (event.subject.installationId !== installation() || event.subject.projectId !== projectId) return deny;
    const allowedOrigin = event.kind === 'deployment' ? env.CL_DEPLOYMENT_RUN_ORIGIN : env.CL_ROLLOUT_RUN_ORIGIN;
    if (event.runUrl && new URL(event.runUrl).origin !== allowedOrigin) event.runUrl = null;
    const response = await client.requestJira(route`/rest/api/3/issue/${event.subject.issueKey}?fields=project`);
    if ([403, 404].includes(response.status)) return deny;
    if (!response.ok) return unavailable;
    const issue = await response.json();
    if (!id(issue.id) || issue.key !== event.subject.issueKey || String(issue.fields?.project?.id) !== projectId) return deny;
    const approval = await kvs.get(approvalPrefix(issue.id) + event.approval);
    const snapshot = approval?.snapshot;
    if (!snapshot?.artifact?.subject || !sameSubject(snapshot.artifact.subject, event.subject) ||
        snapshot.policy.deploymentKey !== policy.deploymentKey || snapshot.policy.rolloutKey !== policy.rolloutKey ||
        Date.parse(event.at) < Date.parse(approval.at)) return deny;
    const deploymentKey = `cl-deployment-proof:${issue.id}:${hash([event.approval, event.deploymentId])}`;
    const key = eventsPrefix(issue.id) + hash([event.kind, event.approval, event.deploymentId, event.eventId]);
    if (event.kind === 'deployment') {
      let checked;
      try { checked = checkDeploymentPassport(signed.passport, env.CL_PASSPORT_PUBLIC_KEY, event.subject, Date.parse(event.startedAt)); }
      catch { return deny; }
      if (checked.approval !== event.approval || checked.policy !== snapshot.policyVersion ||
          Date.parse(event.startedAt) < Date.parse(checked.issuedAt)) return deny;
      const recorded = await persistDeploymentOutcome(kvs, key, deploymentKey, event, {
        acquireLease,
        recordRollback: (key, value) => journal({accountId:'deployment-key:' + hash(policy.deploymentKey), extension:{project:{id:projectId}}},
          'signedRollback', 'recorded', requestDigest(value), {key, value})
      });
      if (!recorded) return deny;
    } else {
      const proof = await kvs.get(deploymentKey);
      if (!proof || Date.parse(event.at) < Date.parse(proof.deployedAt) || !await persistOnce(key, event)) return deny;
    }
    if(event.kind==='deployment'&&event.state==='deployed'){
      const {notifyPromiseOwners}=await import('./rehearsal-forge.js');
      await notifyPromiseOwners(issue.id,projectId,event);
    }
    return accept;
  } catch { return unavailable; }
}

export async function getReleaseOutcomes({ context }) {
  const issueId = context?.extension?.issue?.id;
  if (!context?.accountId || !id(issueId)) throw new Error('Open ChangeLens on a Jira issue.');
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}?fields=project`);
  if (!response.ok) throw new Error('Could not verify Jira issue access.');
  const issue = await response.json();
  const projectId = String(issue.fields?.project?.id ?? '');
  if (String(issue.id) !== String(issueId) || !id(projectId)) throw new Error('Could not verify the Jira issue.');
  const data = await kvs.query().where('key', WhereConditions.beginsWith(eventsPrefix(issueId))).limit(50).getMany();
  const rows = data.results.map(item => item.value).filter(event => event.subject.projectId === projectId &&
    event.subject.issueKey === issue.key && event.subject.installationId === installation());
  rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { rows, partial: Boolean(data.nextCursor) };
}
