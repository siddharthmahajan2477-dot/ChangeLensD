import api, { getAppContext, route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { createHash } from 'node:crypto';
import { canAutomate } from '../config/automation-forge.js';
import { acquireLease } from '../backend/storage-lease.js';
import { aiIssueKey, aiDraftId, aiActivityRow, commentDraft, defaultAiPolicy, jiraCommentBody, validateAiPolicy } from './ai-action-core.js';

const id = /^\d{1,20}$/;
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const policyKey = project => 'cl-ai-policy:' + project;
const prefix = (issue, user) => 'cl-ai-action:' + issue + ':' + hash(user) + ':';
const bodyKey = key => 'cl-ai-draft-body:' + hash(key);
const header = {Accept:'application/json','Content-Type':'application/json'};
const ttl = {unit:'DAYS',value:1};

export async function aiProjectPolicy(projectId) {
  if (!id.test(String(projectId))) throw Error('Choose a Jira project.');
  const saved = await kvs.get(policyKey(projectId));
  return saved ? validateAiPolicy(saved) : defaultAiPolicy;
}

export async function getAiPolicy({context}) {
  const projectId = String(context.extension.project.id);
  const policy = await aiProjectPolicy(projectId);
  const permission = await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=ADMINISTER_PROJECTS`);
  const canManage = permission.ok && (await permission.json()).permissions?.ADMINISTER_PROJECTS?.havePermission === true;
  const appId = getAppContext().appAri.appId;
  return {policy,canManage,url:'https://mcp.atlassian.com/forge/'+appId};
}

export async function saveAiConnectionPolicy({context,payload}) {
  const project = String(context.extension.project.id);
  const policy = validateAiPolicy(payload);
  await kvs.set(policyKey(project),policy);
  return {saved:true,policy};
}

async function issueScope(issueKey, context) {
  if (typeof issueKey !== 'string' || !aiIssueKey.test(issueKey)) throw Error('Choose a Jira issue.');
  const client = api.asUser();
  const response = await client.requestJira(route`/rest/api/3/issue/${issueKey}?fields=project`,{headers:header});
  if (!response.ok) throw Error('Jira issue unavailable.');
  const issue = await response.json();
  const project = String(issue.fields?.project?.id);
  if (issue.key !== issueKey || !id.test(String(issue.id)) || !id.test(project) ||
      (context?.extension?.project?.id && String(context.extension.project.id) !== project)) throw Error('Jira issue is outside this project.');
  let actor = context?.accountId;
  if (!actor) {
    const myself = await client.requestJira(route`/rest/api/3/myself`,{headers:header});
    if (myself.ok) actor = (await myself.json()).accountId;
  }
  if (typeof actor !== 'string' || !actor) throw Error('The invoking Jira account could not be verified.');
  return { client, issue, project, actor };
}

async function requireCommentAccess(scope) {
  const response = await scope.client.requestJira(route`/rest/api/3/mypermissions?issueId=${scope.issue.id}&permissions=ADD_COMMENTS`);
  if (!response.ok || (await response.json()).permissions?.ADD_COMMENTS?.havePermission !== true) throw Error('Jira comment permission is required.');
}

function issueLink(issue, commentId = '') {
  const path = '/browse/' + issue.key + (commentId ? '?focusedCommentId=' + commentId : '');
  try {
    const self = new URL(issue.self);
    if (self.protocol === 'https:' && !self.username && !self.password) return self.origin + path;
  } catch {}
  return path;
}

export async function draftAiComment(payload) {
  try {
    const scope = await issueScope(payload?.issueKey);
    if (!await canAutomate(scope.project, 'aiCommentDrafts') ||
        (await aiProjectPolicy(scope.project)).comment !== 'approval') throw Error('AI comment drafting is disabled in this project.');
    await requireCommentAccess(scope);
    const text = commentDraft(payload?.comment);
    const day = new Date().toISOString().slice(0,10);
    const draftId = hash([scope.actor,scope.issue.id,text,day]);
    const key = prefix(scope.issue.id,scope.actor)+draftId;
    const quota = 'cl-ai-draft-cap:' + hash([scope.actor,scope.project,day]);
    await acquireLease(quota+':lease');
    try {
      let row = await kvs.get(key);
      if (!row) {
        if (!await canAutomate(scope.project, 'aiCommentDrafts') ||
            (await aiProjectPolicy(scope.project)).comment !== 'approval') throw Error('AI drafts are disabled.');
        const count = await kvs.get(quota) ?? 0;
        if (!Number.isSafeInteger(count) || count >= 20) throw Error('Daily AI draft limit reached.');
        const now = new Date().toISOString();
        row = {id:draftId,issueKey:scope.issue.key,source:'External MCP',requester:scope.actor,
          createdAt:now,updatedAt:now,status:'awaiting approval'};
        await kvs.transact().set(key,row).set(bodyKey(key),text,undefined,{ttl}).set(quota,count+1,undefined,{ttl}).execute();
      }
      return {ok:true,...aiActivityRow(row),jiraIssue:issueLink(scope.issue),
        nextStep:'Open ChangeLens → AI Connections → Your Jira comment drafts to review the exact text.'};
    } finally { await kvs.delete(quota+':lease'); }
  } catch { return {ok:false,message:'Could not prepare the comment draft. Check project AI policy, Jira access and comment length.'}; }
}

export async function aiCommentStatus(payload) {
  try {
    const scope = await issueScope(payload?.issueKey);
    if ((await aiProjectPolicy(scope.project)).read !== 'automatic' || !aiDraftId.test(payload?.draftId ?? '')) throw Error('Invalid draft or disabled MCP reads.');
    const key = prefix(scope.issue.id,scope.actor)+payload.draftId;
    const row = await kvs.get(key);
    if (!row) return {ok:false,message:'Draft unavailable to this user.'};
    const expired = row.status === 'awaiting approval' && !await kvs.get(bodyKey(key));
    return {ok:true,...aiActivityRow(expired ? {...row,status:'expired'} : row),jiraIssue:issueLink(scope.issue)};
  } catch { return {ok:false,message:'Draft unavailable to this user.'}; }
}

export async function getAiIssueActivity(request) {
  const {issue, actor} = await issueScope(request.context.extension.issue.key,request.context);
  const data = await kvs.query().where('key',WhereConditions.beginsWith(prefix(issue.id,actor))).limit(50).getMany();
  const rows = await Promise.all(data.results.map(async item => {
    const row = item.value;
    const text = row.status === 'awaiting approval' ? await kvs.get(bodyKey(item.key)) : undefined;
    return {...aiActivityRow(row),status:row.status === 'awaiting approval' && !text ? 'expired' : row.status,
      ...(typeof text === 'string' ? {draft:text} : {})};
  }));
  rows.sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  return {issueKey:issue.key,rows,partial:Boolean(data.nextCursor),checkedAt:new Date().toISOString()};
}

export async function approveAiComment(request) {
  const { draftId } = request.payload;
  if (!aiDraftId.test(draftId ?? '')) throw Error('Choose a Jira comment draft.');
  const scope = await issueScope(request.context.extension.issue.key,request.context);
  const key = prefix(scope.issue.id,scope.actor)+draftId;
  await acquireLease(key+':lease');
  try {
    const row = await kvs.get(key);
    if (row?.status === 'posted') return aiActivityRow(row);
    if (!row || row.status !== 'awaiting approval' || (await aiProjectPolicy(scope.project)).comment !== 'approval') {
      throw Error('This draft is unavailable for approval.');
    }
    const text = await kvs.get(bodyKey(key));
    if (typeof text !== 'string') throw Error('The Jira comment draft expired.');
    await requireCommentAccess(scope);
    let result = {...row,status:'posting unconfirmed',approvedBy:scope.actor,updatedAt:new Date().toISOString()};
    // Reserve the attempt before making the Jira write. Transport ambiguity must not cause a duplicate comment.
    await kvs.set(key,result);
    try {
      const response = await scope.client.requestJira(route`/rest/api/3/issue/${scope.issue.id}/comment`,{
        method:'POST',headers:header,body:JSON.stringify(jiraCommentBody(text,draftId))
      });
      if (response.status === 201) {
        const commentId = String((await response.json()).id);
        if (id.test(commentId)) result = {...result,status:'posted',commentId,link:issueLink(scope.issue,commentId)};
      } else if ([400,401,403,404,422].includes(response.status)) result = {...result,status:'failed'};
    } catch { /* An unresolved write remains unconfirmed. */ }
    await kvs.transact().set(key,result).delete(bodyKey(key)).execute();
    return aiActivityRow(result);
  } finally { await kvs.delete(key+':lease'); }
}
