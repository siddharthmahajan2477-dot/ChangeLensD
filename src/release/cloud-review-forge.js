import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { getReleaseOutcomes } from './outcomes-forge.js';
import { manualCloudObservation, summarizeDeploymentRecords } from './cloud-review.js';
import { checkLiveCloud } from './cloud-native-forge.js';
import { getRecoveryEvidence } from './recovery-forge.js';
import { cloudRollbackView } from './cloud-rollback-forge.js';

import { readCloudHealth } from './cloud-health-forge.js';
import { approvedRunning } from './cloud-verification.js';
import { getAppSailDeploymentRun } from './zoho-deployment-forge.js';
import { cloudConnectionStatuses } from './cloud-connection-store.js';

const observationKey = (issue, receipt) => 'cl-cloud-review:' + issue + ':' + receipt;

export async function readCloudReview(request, loadRelease) {
  const issueId = request.context.extension.issue.id;
  const issueKey = request.context.extension.issue.key;
  const [outcomes, readiness, connections] = await Promise.all([
    getReleaseOutcomes(request), loadRelease(request).catch(() => null), cloudConnectionStatuses(request.context.extension.project.id)
  ]);
  const environments = [...new Set([...outcomes.rows.map(row => row.subject.environment), ...connections.map(row => row.environment)])].sort();
  const requested = request.payload?.environment;
  if (requested && !environments.includes(requested) && readiness?.environment !== requested) throw Error('Choose a recorded environment.');
  const environment = requested || readiness?.environment || outcomes.rows[0]?.subject.environment || environments[0] || null;
  if (environment && !environments.includes(environment)) environments.push(environment);
  const report = summarizeDeploymentRecords(outcomes, environment);
  const observation = report.verification ? await kvs.get(observationKey(issueId, report.verification.receipt)) : null;
  const approved = readiness?.approval && readiness.artifact?.status === 'ready' && readiness.environment === environment
    ? { artifact: readiness.artifact.subject.artifact, commit: readiness.artifact.subject.commit, at: readiness.approval.at } : null;
  const [live, recovery, rollback, zohoRun, health] = await Promise.all([
    request.payload?.live === true ? checkLiveCloud(request.context.extension.project.id, environment, report.verification?.artifact ?? approved?.artifact) : null,
    environment ? getRecoveryEvidence(request.context,environment) : null,
    environment ? cloudRollbackView(request.context,report,environment).catch(() => null) : null,
    getAppSailDeploymentRun(request.context,environment).catch(()=>null),
    readCloudHealth(request.context.extension.project.id,environment,request.payload?.health===true)
  ]);
  return { ...report, issueKey, environments, environment, approved, observation, live, recovery, rollback, zohoRun, health, comparison:approvedRunning(approved,live), checkedAt: new Date().toISOString() };
}

export async function recordCloudReview(request) {
  const { id, key } = request.context.extension.issue;
  const projectId = request.context.extension.project.id;
  const auth = await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${id}&permissions=EDIT_ISSUES`);
  if (!auth.ok || (await auth.json()).permissions?.EDIT_ISSUES?.havePermission !== true) {
    throw Error('Jira issue edit permission is required to record a cloud observation.');
  }
  const outcomes = await getReleaseOutcomes(request);
  const environment = request.payload.environment;
  if (typeof environment !== 'string' || !environment || !outcomes.rows.some(row => row.subject.environment === environment)) {
    throw Error('Choose the deployment environment first.');
  }
  const { verification } = summarizeDeploymentRecords(outcomes, environment);
  const observation = {
    ...manualCloudObservation(request.payload, verification),
    issueKey: key, projectId: String(projectId), reviewer: request.context.accountId, at: new Date().toISOString()
  };
  await kvs.set(observationKey(id, verification.receipt), observation);
  return observation;
}
