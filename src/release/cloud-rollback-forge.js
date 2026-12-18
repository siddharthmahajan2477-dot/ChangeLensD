import api, {route} from '@forge/api';
import {kvs} from '@forge/kvs';
import {createHash, randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {acquireLease} from '../backend/storage-lease.js';
import {getReleaseOutcomes} from './outcomes-forge.js';
import {summarizeDeploymentRecords} from './cloud-review.js';
import {checkLiveCloud, cloudBinding} from './cloud-native-forge.js';
import {rollbackTimeline} from './cloud-verification.js';
import {canApproveCloudRollback, rollbackCandidate, rollbackStatus} from './cloud-rollback.js';

const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const keyFor = (issue, environment) => 'cl-cloud-rollback:' + issue + ':' + hash(environment);
function workflowFor(project,env) {
  const config = cloudBinding('CL_CLOUD_ROLLBACK_CONNECTIONS',project,env);
  if (!config || !/^[A-Za-z0-9][A-Za-z0-9-]{0,99}$/.test(config.owner ?? '') ||
      !/^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/.test(config.repository ?? '') ||
      !/^[1-9]\d{0,15}$/.test(config.repositoryId ?? '') || !/^[1-9]\d{0,15}$/.test(config.workflowId ?? '') ||
      typeof config.ref !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,149}$/.test(config.ref) ||
      config.ref.includes('..') || config.ref.includes('//') || config.ref.endsWith('/') ||
      typeof config.token !== 'string' || !config.token) return null;
  return config;
}
const fingerprint = config => hash([config.owner,config.repository,String(config.repositoryId),String(config.workflowId),config.ref]);

export async function cloudRollbackView(context, report, environment) {
  const previous = await kvs.get(keyFor(context.extension.issue.id,environment));
  const request = rollbackStatus(previous, report);
  const config = workflowFor(context.extension.project.id,environment);
  const target = config ? rollbackCandidate(report) : null;
  const safe = request && {
    id:request.id, status:request.status, target:request.target, requestedAt:request.requestedAt,
    approvedAt:request.approvedAt, requester:request.requester, approver:request.approver, receiptAt:request.receiptAt, runUrl:request.runUrl,
    workflowUrl: config && request.workflow === fingerprint(config)
      ? 'https://github.com/' + config.owner + '/' + config.repository + '/actions/workflows/' + config.workflowId : undefined,
    timeline:rollbackTimeline(request)
  };
  return { configured:Boolean(config), target, request:safe || null };
}

async function authorized(context) {
  const id = context.extension.issue.id;
  const result = await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${id}&permissions=EDIT_ISSUES`);
  if (!result.ok || (await result.json()).permissions?.EDIT_ISSUES?.havePermission !== true) throw Error('Jira edit permission is required.');
}

export async function changeCloudRollback({context,payload}, action, loadWorkflow) {
  const actor = context.accountId, issue = context.extension.issue, project = context.extension.project.id;
  const {environment} = payload;
  if (typeof environment !== 'string' || !environment || environment.length > 150) throw Error('Choose a Jira release environment.');
  await authorized(context);
  const config = workflowFor(project,environment);
  if (!config && action !== 'cancel') throw Error('Set up a trusted rollback workflow for this environment first.');
  const key = keyFor(issue.id, environment);
  await acquireLease(key + ':lease');
  let dispatch;
  try {
    const report = summarizeDeploymentRecords(await getReleaseOutcomes({context}),environment);
    const target = rollbackCandidate(report);
    const previous = rollbackStatus(await kvs.get(key),report);
    if (action === 'cancel') {
      if (previous?.status !== 'requested' || previous.id !== payload.requestId) throw Error('This rollback request is no longer awaiting approval.');
      if (previous.requester !== actor && !(await loadWorkflow(String(project))).approvers.includes(actor)) throw Error('Only the requester or a release approver can cancel this request.');
      const saved = {...previous,status:'cancelled',cancelledBy:actor,cancelledAt:new Date().toISOString()};
      await kvs.transact().set(key,saved).set(key + ':' + saved.id,saved).execute();
      return { status:'cancelled' };
    }
    if (!target) throw Error('A complete signed deployment history and a previous deployed artifact are required.');
    if (action === 'request') {
      if (payload.receipt !== target.receipt) throw Error('Deployment evidence changed. Refresh before requesting rollback.');
      if (previous && !['verified','cancelled','dispatch-rejected'].includes(previous.status)) {
        if (isDeepStrictEqual(previous.target,target) && previous.requester === actor) return { status:previous.status };
        throw Error('A rollback request is already open for this environment.');
      }
      const request = { id:randomUUID(), status:'requested', requester:actor, requestedAt:new Date().toISOString(),
        target, workflow:fingerprint(config) };
      await kvs.transact().set(key,request).set(key + ':' + request.id,request).execute();
      return { status:'requested' };
    }
    const workflow = await loadWorkflow(String(project));
    if (!canApproveCloudRollback({ request:previous, requestId:payload.requestId, actor,
      approvers:workflow.approvers, target, workflow:fingerprint(config) })) {
      throw Error('A separate configured approver and an unchanged rollback request are required.');
    }

    const path = 'https://api.github.com/repos/' + config.owner + '/' + config.repository;
    const headers = { Authorization:'Bearer '+config.token, Accept:'application/vnd.github+json',
      'X-GitHub-Api-Version':'2026-03-10','Content-Type':'application/json' };
    const repo = await api.fetch(path,{headers,redirect:'error'});
    if (!repo.ok || String((await repo.json()).id) !== String(config.repositoryId)) throw Error('The rollback repository could not be verified.');
    const live = await checkLiveCloud(project, environment, target.currentArtifact, false);
    if (live.status !== 'match') throw Error('Fresh cloud evidence must match the current deployment before dispatch.');
    const latest = summarizeDeploymentRecords(await getReleaseOutcomes({context}),environment);
    if (!isDeepStrictEqual(rollbackCandidate(latest),target)) throw Error('Deployment evidence changed before dispatch.');
    const saved = { ...previous, status:'dispatching', approver:actor, approvedAt:new Date().toISOString() };
    await kvs.transact().set(key,saved).set(key + ':' + saved.id,saved).execute();
    dispatch = { saved, path, headers };
  } finally { await kvs.delete(key + ':lease'); }

  const {saved,path,headers} = dispatch;
  let status = 'dispatch-unconfirmed';
  let runUrl;
  try {
    const response = await api.fetch(path + '/actions/workflows/' + config.workflowId + '/dispatches',{
      method:'POST',headers,redirect:'error',body:JSON.stringify({ref:config.ref,inputs:{
        request_id:saved.id, issue_key:issue.key, environment:saved.target.environment,
        deployment_id:saved.target.deploymentId, expected_artifact:saved.target.currentArtifact,
        restore_artifact:saved.target.artifact, restore_commit:saved.target.commit
      }})
    });
    if (response.status === 204 || response.status === 200) status = 'dispatched';
    else if ([400,401,403,404,422].includes(response.status)) status = 'dispatch-rejected';
    if (response.status === 200) {
      const run = (await response.json()).workflow_run_id;
      if (Number.isSafeInteger(run) && run > 0) runUrl = 'https://github.com/' + config.owner + '/' + config.repository + '/actions/runs/' + run;
    }
  } catch { /* The network may fail after dispatch. Leave the request locked against retries. */ }
  const updated = {...saved,status,dispatchStatus:status,dispatchAt:new Date().toISOString(),...(runUrl ? {runUrl} : {})};
  await kvs.transact().set(key,updated).set(key + ':' + saved.id,updated).execute();
  return {status};
}
