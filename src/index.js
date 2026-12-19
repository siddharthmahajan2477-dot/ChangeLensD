import { storeDeployProvenance } from './backend/deploy-provenance.js';
import {criterionNoticeKind,requestEvidenceNotice} from './backend/evidence-notices.js';
import {editSnapshot} from './backend/edit-catalog.js';
import {readTaskEvidence} from './backend/workflow-evidence.js';
import {reviewUpdate,notifyReviewedChanges,reviewProjectUpdates,notifyProjectIssueUpdate} from './backend/change-update.js';
import { answerFeature } from './navigation/feature-answer.js';
import { chat } from '@forge/llm';
import { releaseBrief } from './release/brief.js';
import api, { getAppContext, route } from '@forge/api';
import { guardedOperations } from './backend/request-context.js';
import { makeResolver } from '@forge/resolver';
import { jiraCrm } from './crm/forge.js';
import { saveReviewLink, listReviewLinks } from './confluence/review-links.js';
import { emailThreadStatus, previewReporterUpdate, publishReporterUpdate } from './mail-intake/correspondence.js';
import {operationalTrends} from './dashboard/operational-trends.js';
import {exceptionSettings} from './reminders/exception-followup.js';
import {saveTeamAction,teamActionView} from './evidence/team-workflows.js';
import { stickyBody, readStickies, readFeatureActivity } from './navigation/shared-sticky.js';
import { buildIssuePayload, validateChange } from './intake/form.js';
import { readCreateFieldPage } from './intake/metadata.js';
import { possibleDuplicates } from './intake/duplicates.js';
import { getIssueDuplicateReview, scanProjectDuplicates } from './intake/duplicate-review.js';
import { changeReference, indexDuplicateIssue } from './intake/duplicate-index.js';
import { recentIssuesRequest, normalizeIssues } from './dashboard/recent.js';
import { activityWindow, projectActivity } from './dashboard/activity.js';
import { summarizeProjectWork, consumerCandidates } from './dashboard/project-report.js';
import { createPrivateNote, openPrivateNote, revokePrivateNote, getPrivateNoteHistory } from './actions/private-notes.js';
import { listGmailMessages, createIssueFromGmail } from './mail-intake/gmail-forge.js';
import { savePactCredential } from './release/pact-forge.js';
import { emailConfigured, getEmailRecovery, getEmailIntakeSetup, saveEmailIntakeSetup } from './mail-intake/postmark-forge.js';
import { validateEvidence, commentBody, evidenceRequestBody, recentReports } from './evidence/reports.js';
import { operationalReview, recentOperationalReviews } from './evidence/operational-review.js';
import { validateChecklist, validateDecision, decisionComment } from './evidence/readiness.js';
import { summarizeIssue } from './evidence/issue-context.js';
import { validateTemplate } from './config/template.js';
import { parseChangelog } from './evidence/timeline.js';
import { parseRemoteLinks } from './evidence/remote-links.js';
import { validateSubtask, buildSubtask } from './evidence/subtask.js';
import { reminderBody } from './evidence/notification.js';
import { parseAttachments } from './evidence/attachments.js';
import { discoverForCurrentIssue } from './dependencies/forge-adapter.mjs';
import { getConfluencePage } from './confluence/forge-adapter.js';
import { saveConfluenceProposal, getConfluenceProposal, approveConfluenceProposal, publishConfluenceProposal } from './confluence/proposals.js';
import { getGraphPullRequests } from './graph/forge.js';
import { getBitbucketContext } from './bitbucket/forge.js';
import {
  getReleasePolicy, saveReleasePolicy, checkReleaseConnection, saveGitHubCredential, saveGitHubAppConnection, saveReleaseTarget, hasReleasePolicy,
  getReleaseReadiness, recordEvidenceReviewStart, approveReleaseSnapshot, exportReleaseApprovals, issueReleasePassport
} from './release/forge.js';
import { getArgoConnectionSetup, getReleaseOutcomes } from './release/outcomes-forge.js';
import { readCloudReview, recordCloudReview } from './release/cloud-review-forge.js';
import { saveAppSailRunBinding } from './release/zoho-deployment-forge.js';
import { saveCloudHealth } from './release/cloud-health-forge.js';
import { getCloudConnections, manageCloudConnection } from './release/cloud-connection-forge.js';
import { changeCloudRollback } from './release/cloud-rollback-forge.js';
import { getAiPolicy, saveAiConnectionPolicy, getAiIssueActivity, approveAiComment } from './rovo/ai-actions-forge.js';
import { saveIntakeConfig, getIntakeConfig, getIntakeReceipt } from './mail-intake/forge.js';
import { lookupReportedIssue } from './intake/existing-issue-forge.js';
import { readActionTracking } from './actions/tracking.js';
import { getAutomationSettings, projectAutomation, saveAutomationSettings } from './config/automation-forge.js';
import { validateWorkflow, applyWorkflow, mayRecordDecision, runConfiguredTasks } from './config/workflow.js';
import { loadWorkflow } from './config/workflow-forge.js';
import { getOwnerAcknowledgement, acknowledgeOwnership } from './actions/acknowledgement.js';
import { stateComment } from './evidence/checklist-state.js';
import { getSelfReminderPreferences, setSelfReminderPreferences, getReminderHistory, retryRateLimitedReminder } from './reminders/forge.mjs';
import { createHash } from 'node:crypto';
import { kvs } from '@forge/kvs';

function projectFrom(context) {
  const project = context?.extension?.project;
  if (!project?.id || !project?.key) throw new Error('Open ChangeLens from a Jira project to report a change.');
  return project;
}
async function consumerRoot(context) {
  const key = context?.extension?.issue?.key;
  if (!key) throw new Error('Open ChangeLens from the provider issue.');
  const issue = await jiraGet(route`/rest/api/3/issue/${key}?fields=issuelinks,project`, 'Could not read linked work');
  const candidates = consumerCandidates(issue);
  if (!candidates || !/^\d{1,20}$/.test(issue.id ?? '') || !/^\d{1,20}$/.test(issue.fields?.project?.id ?? '')) {
    throw new Error('Jira did not return the provider issue and links.');
  }
  return { issue, candidates };
}
const consumerMappingKey = (providerId, consumerId) => `cl-consumer:${providerId}:${consumerId}`;

async function baselineKey(context) {
  const project = projectFrom(context);
  if (!context.accountId || !/^\d{1,20}$/.test(project.id)) throw new Error('Open a Jira project as a signed-in user.');
  await jiraGet(route`/rest/api/3/project/${project.id}`, 'Could not verify Jira project access');
  const hash = createHash('sha256').update(JSON.stringify([project.id, context.accountId])).digest('hex');
  return `cl-project-baseline:${hash}`;
}
async function jiraGet(path, message) {
  const response = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`${message} (HTTP ${response.status}). Check project access and permissions.`);
  return response.json();
}
// All Jira writes run as the current user. An uncertain response must not be retried blindly.
async function createIssueComment(issueKey, body) {
  let response;
  try {
    response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
  } catch {
    return { status: 'unknown', message: 'Could not confirm the comment was saved. Check Jira comments before retrying.' };
  }
  if (response.status >= 500) return { status: 'unknown', message: 'Jira did not confirm the result. Check comments before retrying.' };
  if (!response.ok) return { status: 'rejected', message: `Jira rejected the comment (HTTP ${response.status}). Check access and comment permissions.` };
  const data = await response.json().catch(() => ({}));
  if (!data.id) return { status: 'unknown', message: 'No comment ID returned. Check Jira comments before retrying.' };
  return { status: 'saved', commentId: data.id };
}
async function diagramIssue({context, payload}) {
  const key = context?.extension?.issue?.key;
  if (key) return key;
  const result = await lookupReportedIssue({context, payload:{issueKey:payload?.issueKey}});
  if (result.status !== 'found') throw new Error('Choose a visible Jira issue in this project.');
  return result.issue.key;
}
async function issueTypes(projectId) {
  const data = await jiraGet(route`/rest/api/3/issue/createmeta/${projectId}/issuetypes?maxResults=100`, 'Could not load issue types');
  return (data.issueTypes ?? data.values ?? []).filter((type) => !type.subtask).map(({ id, name }) => ({ id, name }));
}
async function createFields(projectId, typeId) {
  let startAt = 0;
  const fields = [];
  while (true) {
    const page = await jiraGet(route`/rest/api/3/issue/createmeta/${projectId}/issuetypes/${typeId}?startAt=${startAt}&maxResults=100`, 'Could not load available fields');
    const values = readCreateFieldPage(page);
    fields.push(...values);
    if (!values.length || page.isLast === true || (Number.isInteger(page.total) && startAt + values.length >= page.total)) break;
    if (page.isLast === undefined && !Number.isInteger(page.total)) break;
    startAt += values.length;
    if (startAt > 2000) throw new Error('Too many Jira fields to inspect safely.');
  }
  return fields;
}
function fieldOptions(fields) {
  const byId = Object.fromEntries(fields.map((f) => [f.fieldId ?? f.key, f]));
  const priority = byId.priority;
  return { assigneeAvailable: !!byId.assignee, dueDateAvailable: !!byId.duedate,
    priorities: (priority?.allowedValues ?? []).filter((p) => p.id && p.name).map(({ id, name }) => ({ id, name })) };
}
import {rehearsal,todayCriteria} from './release/rehearsal-forge.js';
import { issueContext as readAssistantIssue } from './rovo-action.js';

async function scopedIssueRequest({context,payload}) {
  const ref = context.extension.issue?.id || payload.issueKey;
  if (!ref || !/^(?:[0-9]+|[A-Z][A-Z0-9_]*-[1-9][0-9]*)$/.test(ref)) throw Error('Choose a project issue.');
  const issue = await jiraGet(route`/rest/api/3/issue/${ref}?fields=project`, 'Issue unavailable');
  if (String(issue.fields.project.id) !== String(context.extension.project.id)) throw Error('Choose a project issue.');
  const scoped = {context:{...context,extension:{...context.extension,issue:{id:String(issue.id),key:issue.key}}}};
  return scoped;
}
async function verifyConnectionIssue({context,payload}) {
  const scoped = await scopedIssueRequest({context,payload});
  const issue = scoped.context.extension.issue;
  switch (payload.provider) {
    case 'Teamwork Graph': {
      const result = await getGraphPullRequests(scoped);
      return {connectionVerified:result.status === 'ok',message:result.status === 'ok' ? 'Graph responded. Visible linked PRs: ' + result.requests.length : result.message};
    }
    case 'Rovo':
    case 'Atlassian MCP': {
      const result = await readAssistantIssue({issueKey:issue.key});
      return {message:result.ok ? 'Shared Jira action returned ' + issue.key + '. Confirm client access by requesting the same issue in ' + payload.provider + '.' : result.message};
    }
    case 'Argo': {
      const result = await getReleaseOutcomes(scoped);
      const receipt = result.rows.find(row => row.kind === 'rollout');
      return {connectionVerified:Boolean(receipt),message:receipt ? 'Recorded signed rollout: ' + receipt.state + ' � ' + receipt.at : 'No rollout receipt in the latest visible outcomes for this issue.'};
    }
    case 'Pact': {
      const release = await getReleaseReadiness(scoped, loadWorkflow, loadChecklist);
      return {message:release.pact?.message || (release.pact ? 'Compatibility result: ' + release.pact.status : 'Save a release policy and candidate target first.')};
    }
    case 'Forge LLM': {
      if (process.env.CL_LLM_ENABLED !== 'true') return {message:'Model calls are disabled in this Forge environment.'};
      const release = await getReleaseReadiness(scoped, loadWorkflow, loadChecklist);
      const brief = await releaseBrief(release, issue.key, chat, true);
      return {connectionVerified:brief.mode === 'ai',message:brief.mode === 'ai' ? 'Model returned a valid ranking for ' + issue.key : 'Model ranking unavailable. Standard evidence remains accessible.'};
    }
    default: throw Error('Unknown connection.');
  }
}
import {loadChecklist,readVerdicts} from './release/read-verdicts.js';
import {getLinkedWarnings} from './bitbucket/linked-warnings.js';
const operations = {
  getDeployProvenance: async () => {
    let deployment;
    try { deployment = JSON.parse(process.env.CL_DEPLOY_PROVENANCE ?? 'null'); } catch {}
    return storeDeployProvenance(kvs, getAppContext(), deployment);
  },
  reviewUpdate, notifyReviewedChanges, reviewProjectUpdates, notifyProjectIssueUpdate,
  getTaskRelease: async request => readTaskEvidence(await scopedIssueRequest(request),operations,
    async context => kvs.get(await baselineKey(context))),
  getLinkedWarnings,
  verifyConnectionIssue, savePactCredential, getArgoConnectionSetup,
  getChangeSummaryCriteria: request => todayCriteria(request, loadChecklist),
  getTodayCriteria: async request => {
    const data=await readVerdicts(request);
    let requested=false;
    if(data.criteria?.some(row=>criterionNoticeKind(row.verdict))) {
      try {
        const issue=await jiraGet(route`/rest/api/3/issue/${data.issueKey}?fields=project,status,assignee`,'Issue unavailable');
        const fallback=issue.fields.assignee?.accountId ? [] : (await loadWorkflow(issue.fields.project.id)).approvers.slice(0,1);
        for(const kind of ['regression','missing']){
          const matching=data.criteria.filter(row=>criterionNoticeKind(row.verdict)===kind);
          if(!matching.length)continue;
          const owner=issue.fields.assignee?.accountId;
          const recipients=owner ? [owner] : kind==='missing' ? fallback : [];
          for(const row of matching){
            const sent=await requestEvidenceNotice(issue,kind,recipients,[data.commit ?? null,row.name]).catch(()=>false);
            requested=sent||requested;
          }
        }
      } catch { /* A notification failure must not hide criterion evidence. */ }
    }
    return requested ? {...data,notification:'Requested'} : data;
  },
  authorizeBitbucket: async () => {
    if (process.env.CL_BITBUCKET_ENABLED !== 'true') return {status:'unavailable',message:'Bitbucket OAuth setup is required.'};
    const account = api.asUser().withProvider('changelens-bitbucket','bitbucket-cloud-api');
    if (!await account.hasCredentials()) await account.requestCredentials();
    return {status:'connected',message:'Bitbucket account authorized. Use the CI check to verify repository access.'};
  },
  getConnectionSettings: async req => {
    const {policy,oauthEnabled} = await getReleasePolicy(req);
    let bitbucketAuthorized = false;
    if (oauthEnabled) {
      try { bitbucketAuthorized = await api.asUser().withProvider('changelens-bitbucket','bitbucket-cloud-api').hasCredentials(); }
      catch { /* Authorization status may be unavailable. */ }
    }
    return {oauthEnabled, bitbucketAuthorized, policy: Boolean(policy), github:policy?.provider === 'github', bitbucket:policy?.provider === 'bitbucket', pact: Boolean(policy?.pactMode && policy.pactMode !== 'off'),
      rollout: Boolean(policy?.rolloutKey), mail: await emailConfigured(String(req.context.extension.project.id)),
      llm: process.env.CL_LLM_ENABLED === 'true'};
  },

  rehearsal,
  askChangeLens: async request => {
    const scoped = request.payload.issueKey ? await scopedIssueRequest(request) : request;
    return answerFeature({...scoped,payload:request.payload}, operations, chat, process.env.CL_LLM_ENABLED === 'true');
  },
  jiraCrm,
  getReleasePolicy, saveReleasePolicy, checkReleaseConnection, saveGitHubCredential, saveGitHubAppConnection,
  saveReleaseTarget: request => saveReleaseTarget(request, loadWorkflow),
  explainRelease: async request => {
    const release = await getReleaseReadiness(request, loadWorkflow, loadChecklist);
    return releaseBrief(release, request.context.extension?.issue?.key, chat, process.env.CL_LLM_ENABLED === 'true');
  },
  recordEvidenceReviewStart: request => recordEvidenceReviewStart(request, loadWorkflow),
  getReleaseReadiness: request => getReleaseReadiness(request, loadWorkflow, loadChecklist),
  approveReleaseSnapshot: request => approveReleaseSnapshot(request, loadWorkflow, loadChecklist),
  exportReleaseApprovals: request => exportReleaseApprovals(request, loadWorkflow),
  issueReleasePassport: request => issueReleasePassport(request, loadWorkflow, loadChecklist),
  getReleaseOutcomes,
  getCloudConnections, manageCloudConnection, saveAppSailRunBinding, saveCloudHealth,
  getAiPolicy, saveAiConnectionPolicy,
  getAiIssueActivity: async request => getAiIssueActivity(await scopedIssueRequest(request)),
  approveAiComment: async request => approveAiComment({ ...await scopedIssueRequest(request), payload:request.payload }),
  getCloudReview: async request => readCloudReview({ ...await scopedIssueRequest(request), payload: request.payload },
    scoped => getReleaseReadiness(scoped, loadWorkflow, loadChecklist)),
  recordCloudReview: async request => recordCloudReview({ ...await scopedIssueRequest(request), payload: request.payload }),
  requestCloudRollback: async request => changeCloudRollback({ ...await scopedIssueRequest(request), payload:request.payload },'request',loadWorkflow),
  approveCloudRollback: async request => changeCloudRollback({ ...await scopedIssueRequest(request), payload:request.payload },'approve',loadWorkflow),
  cancelCloudRollback: async request => changeCloudRollback({ ...await scopedIssueRequest(request), payload:request.payload },'cancel',loadWorkflow),
  getIssueDuplicateReview,
  createPrivateNote, openPrivateNote, revokePrivateNote, getPrivateNoteHistory,
  getEmailRecovery, getEmailIntakeSetup, saveEmailIntakeSetup, listGmailMessages, createIssueFromGmail,
  getReminderHistory, retryRateLimitedReminder,
  escalateOverdueIssue: async ({ context, payload }) => {
    const project = projectFrom(context);
    const key = context?.extension?.issue?.key;
    const recipient = payload?.recipient;
    if (!key || !context.accountId || payload?.confirmed !== true) throw new Error('Confirm the overdue escalation from a Jira issue.');
    const workflow = await loadWorkflow(project.id);
    if (typeof recipient !== 'string' || !workflow.approvers.includes(recipient)) throw new Error('Choose a configured project approver.');
    const issue = await jiraGet(route`/rest/api/3/issue/${key}?fields=project,assignee,duedate,status`, 'Could not check the Jira issue');
    if (String(issue.fields?.project?.id) !== String(project.id) || !issue.id ||
        (issue.fields?.assignee?.accountId !== context.accountId && !workflow.approvers.includes(context.accountId))) {
      throw new Error('Only the current assignee or a project approver can escalate this issue.');
    }
    const today = new Date().toISOString().slice(0, 10);
    if (!summarizeProjectWork({ issues: [issue] }, today).rows[0].overdue) throw new Error('This issue must be overdue and unresolved (UTC date).');
    const digest = createHash('sha256').update(JSON.stringify([issue.id, recipient, today])).digest('hex');
    try {
      await kvs.set(`cl-escalation:${digest}`, true, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { unit: 'DAYS', value: 2 } });
    } catch { throw new Error('An escalation may already exist for this approver today. Check before trying again.'); }
    try {
      const response = await api.asUser().requestJira(route`/rest/api/3/issue/${key}/notify`, {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: `ChangeLens: overdue Jira issue ${key}`,
          textBody: `Please review the overdue work on ${key} in Jira.`,
          to: { users: [{ accountId: recipient }], assignee: false, reporter: false, watchers: false, voters: false } })
      });
      if (response.status === 204) return { status: 'queued' };
      return { status: response.status >= 500 ? 'unknown' : 'rejected', httpStatus: response.status };
    } catch { return { status: 'unknown' }; }
  },
  getProjectReport: async ({ context, payload }) => {
    const project = projectFrom(context);
    const next = recentIssuesRequest(project.id);
    next.maxResults = 100;
    next.fields.push('description');
    const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(next)
    });
    if (!response.ok) throw new Error('Could not read work items for this project.');
    const at = new Date();
    const today = activityWindow(payload?.timeZone, at).dates.at(-1);
    const report = summarizeProjectWork(await response.json(), today, context.accountId);
    const inspected = report.rows.filter(row => row.done === false && /^[A-Z][A-Z0-9_]*-\d+$/.test(row.key ?? '')).slice(0, 8);
    await Promise.all(inspected.map(async row => {
      row.readiness = 'unknown';
      try {
        const checklist = await loadChecklist(row.key);
        if (checklist.status === 'found') row.readiness = validateChecklist(checklist).result.status;
      } catch { /* Keep unreadable or incomplete checklists unknown. */ }
    }));
    const blocked = inspected.filter(row => row.readiness === 'blocked').map(row => row.key);
    const snapshot = { at: at.toISOString(), timeZone: payload.timeZone, counts: report.counts, complete: report.complete,
      checklistCoverage: inspected.length, blockedCount: blocked.length };
    let baseline = null;
    const key = await baselineKey(context);
    if (payload?.saveBaseline === true) {
      await kvs.set(key, snapshot);
      baseline = snapshot;
    } else baseline = await kvs.get(key) ?? null;
    return { ...snapshot, project: project.key, rows: report.rows, blocked, baseline };
  },
  setConsumerMapping: async ({ context, payload }) => {
    const { issue, candidates } = await consumerRoot(context);
    const workflow = await loadWorkflow(issue.fields.project.id);
    if (!workflow.approvers.includes(context.accountId)) throw new Error('Only a project approver can confirm consumer impact.');
    const { key, state } = payload ?? {};
    const pacticipant = typeof payload?.pacticipant === 'string' ? payload.pacticipant.trim() : '';
    if (pacticipant.length > 100 || /[\u0000-\u001f]/.test(pacticipant)) throw new Error('Use a Pact participant name of up to 100 characters.');
    if (!['confirmed', 'not-affected', 'unreviewed'].includes(state) || !candidates.some(item => item.key === key)) {
      throw new Error('Choose a visible, directly linked Jira issue and a valid impact decision.');
    }
    const related = await jiraGet(route`/rest/api/3/issue/${key}?fields=project`, 'Could not verify the linked issue');
    if (!/^\d{1,20}$/.test(related.id ?? '')) throw new Error('Could not verify the consumer issue ID.');
    const storageKey = consumerMappingKey(issue.id, related.id);
    const previous = await kvs.get(storageKey);
    if (state === 'unreviewed') await kvs.delete(storageKey);
    else await kvs.set(storageKey, { state, actor: context.accountId, at: new Date().toISOString(),
      ...(state === 'confirmed' && pacticipant ? { pacticipant } : {}) });
    return { status: 'saved', [editSnapshot]: { key, before: [previous?.state ?? 'unreviewed', previous?.pacticipant ?? ''], after: [state, state === 'confirmed' ? pacticipant : ''] } };
  },
  getConsumerReadiness: async ({ context }) => {
    const { issue: provider, candidates } = await consumerRoot(context);
    const workflow = await loadWorkflow(provider.fields.project.id);
    const rows = await Promise.all(candidates.slice(0, 8).map(async ({ key, labels }) => {
      let issue;
      try { issue = await jiraGet(route`/rest/api/3/issue/${key}?fields=summary,assignee,status`, 'Could not load candidate'); }
      catch { return { key, labels, availability: 'unavailable' }; }
      let checklist;
      try { checklist = await loadChecklist(key); } catch { checklist = null; }
      const mapping = /^\d{1,20}$/.test(issue.id ?? '') ? await kvs.get(consumerMappingKey(provider.id, issue.id)) : null;
      return {
        key, labels, availability: 'available', summary: issue.fields?.summary ?? null,
        owner: issue.fields?.assignee?.displayName ?? null,
        readiness: checklist?.status === 'found' ? validateChecklist(checklist).result.status : 'unknown',
        target: checklist?.target ?? null, impact: mapping?.state ?? 'unreviewed',
        reviewedAt: mapping?.at ?? null, pacticipant: mapping?.pacticipant ?? null
      };
    }));
    return { rows, observed: candidates.length, canReview: workflow.approvers.includes(context.accountId) };
  },
  getAutomationSettings, saveAutomationSettings,
  getWorkflowSettings: ({ context }) => loadWorkflow(projectFrom(context).id),
  saveWorkflowSettings: async ({ context, payload }) => {
    const project = projectFrom(context);
    const settings = validateWorkflow(payload);
    const previous = await loadWorkflow(project.id);
    if (settings.rules.some(rule => rule.tasks.length)) {
      const data = await jiraGet(route`/rest/api/3/issue/createmeta/${project.id}/issuetypes?maxResults=100`, 'Could not load subtask types');
      const types = new Set((data.issueTypes ?? data.values ?? []).filter(type => type.subtask).map(type => type.id));
      if (settings.rules.some(rule => rule.tasks.length && !types.has(rule.subtaskType))) {
        return { status: 'rejected', message: 'Choose a subtask type available in this Jira project.' };
      }
    }
    const response = await api.asUser().requestJira(route`/rest/api/3/project/${project.id}/properties/changelens-workflow-v1`, {
      method: 'PUT', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    return response.ok ? { status: 'saved', [editSnapshot]:{before:previous,after:settings} } : { status: 'rejected', message: 'Jira rejected the setting. Check project administrator permissions.' };
  },
  getOwnerAcknowledgement, acknowledgeOwnership,
  getProjectActivity: async ({ context, payload }) => {
    const project = projectFrom(context);
    const projectId = String(project.id);
    if (!/^\d{1,20}$/.test(projectId)) throw new Error('Invalid Jira project context.');
    const timeZone = payload?.timeZone;
    const range = payload?.range;
    const client = api.asUser();
    let firstIssueAt;
    if (range === 'since') {
      const first = await client.requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jql: `project = ${projectId} AND labels = "changelens-source-form" ORDER BY created ASC, key ASC`,
          fields: ['created'],
          maxResults: 1
        })
      });
      if (!first.ok) throw new Error('Could not find the first ChangeLens-created issue.');
      const result = await first.json();
      if (!Array.isArray(result?.issues)) throw new Error('Jira returned an invalid issue list.');
      if (!result.issues.length && result.isLast === true) return { status: 'no-start', days: [] };
      firstIssueAt = result.issues[0]?.fields?.created;
      if (typeof firstIssueAt !== 'string' || !/(?:Z|[+-]\d{2}:?\d{2})$/.test(firstIssueAt) ||
          !Number.isFinite(Date.parse(firstIssueAt))) throw new Error('The first issue creation date is unavailable.');
    }
    const window = activityWindow(timeZone, new Date(), range, firstIssueAt);
    // Include a buffer for the difference between the Jira account and display time zones.
    const query = {
      jql: `project = ${projectId} AND created >= -${window.dates.length + 2}d ORDER BY created DESC, key DESC`,
      fields: ['summary', 'created', 'status'],
      maxResults: 100
    };
    const issues = [];
    let page;
    const maxPages = range === undefined ? 1 : 10;
    for (let index = 0; index < maxPages; index++) {
      const response = await client.requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(query)
      });
      if (!response.ok) throw new Error(`Could not load Jira activity (HTTP ${response.status}).`);
      page = await response.json();
      if (!Array.isArray(page?.issues)) throw new Error('Jira returned an invalid issue list.');
      issues.push(...page.issues);
      if (!page.nextPageToken || page.nextPageToken === query.nextPageToken) break;
      query.nextPageToken = page.nextPageToken;
    }
    return projectActivity({ ...page, issues }, window, timeZone);
  },
  getSelfReminderPreferences, setSelfReminderPreferences,
  discoverLinkedCandidates: discoverForCurrentIssue,
  getConfluencePage,
  saveConfluenceProposal: request => saveConfluenceProposal(request, loadWorkflow),
  getConfluenceProposal: request => getConfluenceProposal(request, loadWorkflow),
  approveConfluenceProposal: request => approveConfluenceProposal(request, loadWorkflow),
  publishConfluenceProposal: request => publishConfluenceProposal(request, loadWorkflow),
  getGraphPullRequests,
  getBitbucketContext,
  saveIntakeConfig, getIntakeConfig, getIntakeReceipt,
  lookupReportedIssue,
  saveReviewLink, listReviewLinks,
  emailThreadStatus, previewReporterUpdate, publishReporterUpdate,
  getOperationalTrends: async({context})=>{
    const project=projectFrom(context);
    const response=await api.asUser().requestJira(route`/rest/api/3/search/jql`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...recentIssuesRequest(project.id),fields:['summary'],maxResults:12})});
    if(!response.ok)throw Error('Could not load project issues.');
    const result=await response.json(),issues=result.issues||[];
    const pages=await Promise.allSettled(issues.map(issue=>jiraGet(route`/rest/api/3/issue/${issue.id}/comment?orderBy=-created&maxResults=100`,'Comments unavailable')));
    const visible=pages.filter(x=>x.status==='fulfilled').map(x=>x.value);
    return {days:operationalTrends(visible),inspected:visible.length,partial:!!result.nextPageToken||visible.length<issues.length||visible.some(p=>p.total>p.comments.length)};
  },
  exceptionSettings,
  saveTeamAction:req=>saveTeamAction(req,()=>getReleaseReadiness(req,loadWorkflow,loadChecklist)),
  teamActionView:req=>teamActionView(req,()=>getReleaseReadiness(req,loadWorkflow,loadChecklist)),
  getServiceSources: async ({context,payload}) => {
    const {candidates}=await consumerRoot(context);
    if(!candidates.some(item=>item.key===payload?.key))throw Error('Choose a visible directly linked service.');
    const item=await jiraGet(route`/rest/api/3/issue/${payload.key}?fields=project`,'Consumer issue unavailable');
    const target={...context,extension:{...context.extension,issue:{id:item.id,key:item.key},project:{id:item.fields.project.id,key:item.fields.project.key}}};
    return getGraphPullRequests({context:target});
  },
  getDiagramActivity: async (request) => {
    const key = await diagramIssue(request);
    const comments = await jiraGet(route`/rest/api/3/issue/${key}/comment?orderBy=-created&maxResults=100`, 'Could not load shared notes');
    const history = await jiraGet(route`/rest/api/3/issue/${key}/changelog?maxResults=1`, 'Could not read issue changes').then(async first => {
      const startAt = Math.max(0, Number(first.total || 0) - 10);
      return parseChangelog(await jiraGet(route`/rest/api/3/issue/${key}/changelog?startAt=${startAt}&maxResults=10`, 'Could not load recent changes'));
    }).catch(() => null);
    return { key, notes: readStickies(comments), records: readFeatureActivity(comments), history: history?.events ?? null };
  },
  saveDiagramSticky: async (request) => {
    const body = stickyBody(request.payload?.target, request.payload?.content);
    return createIssueComment(await diagramIssue(request), body);
  },
  getRemoteLinks: async ({ context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    return parseRemoteLinks(await jiraGet(route`/rest/api/3/issue/${issueKey}/remotelink`, 'Could not load Jira remote links'));
  },
  getIssueTimeline: async ({ context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    const first = await jiraGet(route`/rest/api/3/issue/${issueKey}/changelog?startAt=0&maxResults=1`, 'Could not load Jira history');
    if (!Number.isInteger(first.total)) throw new Error('Jira did not return the history size.');
    const startAt = Math.max(0, first.total - 50);
    const page = await jiraGet(route`/rest/api/3/issue/${issueKey}/changelog?startAt=${startAt}&maxResults=50`, 'Could not load Jira history');
    return parseChangelog(page);
  },
  getChecklistTemplate: async ({ context }) => {
    const project = projectFrom(context);
    const response = await api.asUser().requestJira(route`/rest/api/3/project/${project.id}/properties/changelens-checklist-template-v1`, { headers: { Accept: 'application/json' } });
    if (response.status === 404) return { configured: false, checks: [] };
    if (!response.ok) throw new Error(`Could not read checklist template (HTTP ${response.status}).`);
    const data = await response.json();
    const value = validateTemplate(data.value);
    return { configured: true, checks: value.checks };
  },
  saveChecklistTemplate: async ({ payload, context }) => {
    const project = projectFrom(context);
    const value = validateTemplate(payload);
    const previous = await operations.getChecklistTemplate({context});
    const response = await api.asUser().requestJira(route`/rest/api/3/project/${project.id}/properties/changelens-checklist-template-v1`, {
      method: 'PUT', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(value)
    });
    if (!response.ok) return { status: 'rejected', message: `Could not save template (HTTP ${response.status}). Jira project admin permission may be required.` };
    return { status: 'saved', [editSnapshot]:{before:previous.checks,after:value.checks} };
  },
  getSubtaskTypes: async ({ context }) => {
    const project = projectFrom(context);
    const data = await jiraGet(route`/rest/api/3/issue/createmeta/${project.id}/issuetypes?maxResults=100`, 'Could not load issue types');
    return (data.issueTypes ?? data.values ?? []).filter((type) => type.subtask && type.id && type.name).map(({ id, name }) => ({ id, name }));
  },
  getSubtaskFields: async ({ payload, context }) => {
    const project = projectFrom(context);
    const typeId = String(payload?.issueType ?? '');
    const data = await jiraGet(route`/rest/api/3/issue/createmeta/${project.id}/issuetypes?maxResults=100`, 'Could not load issue types');
    if (!(data.issueTypes ?? data.values ?? []).some((type) => type.subtask && type.id === typeId)) throw new Error('Select an available subtask type.');
    return fieldOptions(await createFields(project.id, typeId));
  },
  createSubtask: async ({ payload, context }) => {
    const project = projectFrom(context); const parentKey = context?.extension?.issue?.key;
    if (!parentKey) throw new Error('Open this panel on a Jira issue.');
    let subtask;
    try { subtask = validateSubtask(payload); }
    catch (error) { return { status: 'rejected', message: error.message }; }
    const metadata = await jiraGet(route`/rest/api/3/issue/createmeta/${project.id}/issuetypes?maxResults=100`, 'Could not load issue types');
    if (!(metadata.issueTypes ?? metadata.values ?? []).some((item) => item.subtask && item.id === subtask.issueType)) return { status: 'rejected', message: 'That subtask type is not available in this project.' };
    const fields = fieldOptions(await createFields(project.id, subtask.issueType));
    if (subtask.assignee && !fields.assigneeAvailable) return { status: 'rejected', message: 'Assignee is not available on this Jira create screen.' };
    if (subtask.dueDate && !fields.dueDateAvailable) return { status: 'rejected', message: 'Due date is not available on this Jira create screen.' };
    let response;
    try {
      response = await api.asUser().requestJira(route`/rest/api/3/issue`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(buildSubtask(project.id, parentKey, subtask)) });
    } catch { return { status: 'unknown', message: 'Could not confirm subtask creation. Check Jira before trying again.' }; }
    if (response.status >= 500) return { status: 'unknown', message: 'Jira did not confirm creation. Check Jira before trying again.' };
    if (!response.ok) { const data = await response.json().catch(() => ({})); const details = [...(data.errorMessages ?? []), ...Object.values(data.errors ?? {})].join(' '); return { status: 'rejected', message: `Jira rejected the subtask (HTTP ${response.status}). ${details || 'Check permissions and required project fields.'}` }; }
    const data = await response.json().catch(() => ({}));
    if (!data.key) return { status: 'unknown', message: 'No issue key returned. Check Jira before trying again.' };
    return { status: 'created', issueKey: data.key };
  },
  notifyCurrentAssignee: async ({ context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    const issue = await jiraGet(route`/rest/api/3/issue/${issueKey}?fields=assignee`, 'Could not check current assignee');
    if (!issue.fields?.assignee?.accountId) return { status: 'rejected', message: 'No assignee is available on this issue; no notification was requested.' };
    let response;
    try {
      response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/notify`, {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(reminderBody(issueKey))
      });
    } catch { return { status: 'unknown', message: 'Could not confirm the notification request. Check before trying again.' }; }
    if (response.status === 204) return { status: 'queued', message: 'Jira accepted the notification for its mail queue. Delivery is not verified.' };
    if (response.status >= 500) return { status: 'unknown', message: 'Jira did not confirm the request. Check before trying again.' };
    return { status: 'rejected', message: `Jira rejected the notification (HTTP ${response.status}). Check permissions and Jira mail configuration.` };
  },
  getEvidenceAttachments: async ({ context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    return parseAttachments(await jiraGet(route`/rest/api/3/issue/${issueKey}?fields=attachment`, 'Could not load Jira attachments'));
  },
  getActionTracking: async ({ context }) => {
    const rootKey = context?.extension?.issue?.key;
    return readActionTracking({ rootKey, fetchIssue: async (key) => jiraGet(route`/rest/api/3/issue/${key}?fields=summary,status,assignee,duedate,updated,subtasks`, 'Could not load Jira work item') });
  },
  getIssueContext: async ({ context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    const data = await jiraGet(route`/rest/api/3/issue/${issueKey}?fields=summary,status,assignee,duedate,subtasks,issuelinks`, 'Could not load Jira issue context');
    return summarizeIssue(data);
  },
  getCurrentChecklist: async ({ context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    return loadChecklist(issueKey);
  },
  saveReview: async ({ payload, context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    let body;
    let outcome;
    let evidenceIssues, snapshot;
    if (payload?.kind === 'checklist') {
      const assessment = validateChecklist(payload);
      const current = await loadChecklist(issueKey);
      if (['invalid', 'incomplete', 'conflict'].includes(current.status)) return { status: 'rejected', message: 'Cannot safely determine the latest checklist; review Jira comments.' };
      const expected = typeof payload.baseCommentId === 'string' ? payload.baseCommentId : null;
      const actual = current.status === 'found' ? current.commentId : null;
      if (expected !== actual) return { status: 'conflict', message: 'Checklist changed since you opened it. Reload before saving; your current entries remain visible.' };
      snapshot = {key:'checklist', before:[current.checks ?? [],current.target ?? null], after:[assessment.checks,assessment.target ?? null]};
      body = stateComment(assessment, actual); outcome = assessment.result.status;
      evidenceIssues = assessment.result.reasons
        .filter(reason => ['evidence-stale', 'evidence-currency-unknown'].includes(reason.code))
        .map(reason => ({ code: reason.code, name: assessment.checks[Number(reason.checkId) - 1].name }));
    }
    else if (payload?.kind === 'decision') {
      const decision = validateDecision(payload);
      const project = projectFrom(context);
      if (decision.decision === 'proceed' && await hasReleasePolicy(project.id)) {
        return { status: 'rejected', message: 'Approve the current release snapshot from the Release Readiness panel.' };
      }
      const workflow = await loadWorkflow(project.id);
      if (!mayRecordDecision(decision.decision, context.accountId, workflow)) {
        return { status: 'rejected', message: workflow.approvers.length ? 'Only a configured project approver can record this decision.' : 'A project administrator must configure approvers before a Proceed decision can be recorded.' };
      }
      body = decisionComment(decision, workflow.approvers.length > 0);
    }
    else throw new Error('Unsupported review type.');
    const result = await createIssueComment(issueKey, body);
    return outcome && result.status === 'saved' ? { ...result, outcome, evidenceIssues, [editSnapshot]:snapshot } : result;
  },
  getEvidenceReports: async ({ context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    const data = await jiraGet(route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=100`, 'Could not load Jira comments');
    return recentReports(data);
  },
  addEvidenceReport: async ({ payload, context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    const report = validateEvidence(payload);
    return createIssueComment(issueKey, commentBody(report));
  },
  requestReviewEvidence: async ({ payload, context }) => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    return createIssueComment(issueKey, evidenceRequestBody(payload));
  },
  getOperationalReviews: async ({ context }) => {
    const key = context?.extension?.issue?.key;
    if (!key) throw new Error('Open this panel on a Jira issue.');
    const data = await jiraGet(route`/rest/api/3/issue/${key}/comment?orderBy=-created&maxResults=100`, 'Could not load review records');
    return recentOperationalReviews(data);
  },
  recordOperationalReview: async ({ payload, context }) => {
    const key = context?.extension?.issue?.key;
    if (!key) throw new Error('Open this panel on a Jira issue.');
    const project = projectFrom(context);
    const workflow = await loadWorkflow(project.id);
    const review = operationalReview(payload, workflow.approvers.includes(context.accountId), new Date().toISOString());
    return createIssueComment(key, review);
  },
  findPossibleDuplicates: async ({ payload, context }) => {
    const project = projectFrom(context);
    const summary = typeof payload?.summary === 'string' ? payload.summary.trim() : '';
    if (!summary || summary.length > 255) throw new Error('Enter a summary first.');
    const request = recentIssuesRequest(project.id); request.maxResults = 50;
    const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(request)
    });
    if (!response.ok) throw new Error(`Could not check Jira work items (HTTP ${response.status}).`);
    const data = await response.json();
    if (!Array.isArray(data.issues)) throw new Error('Jira returned an invalid issue list.');
    return { matches: possibleDuplicates(summary, data.issues), scanned: data.issues.length, hasMore: Boolean(data.nextPageToken) };
  },
  getTaskIssues: async ({context,payload}) => {
    const query=recentIssuesRequest(context.extension.project.id);
    if(payload.mine===true) query.jql=query.jql.replace(' ORDER BY',' AND assignee = currentUser() ORDER BY');
    query.maxResults=10;
    if(payload.cursor) {
      if(typeof payload.cursor!=='string' || payload.cursor.length>4096) throw Error('Invalid page.');
      query.nextPageToken=payload.cursor;
    }
    const response=await api.asUser().requestJira(route`/rest/api/3/search/jql`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(query)});
    if(!response.ok) throw Error('Task page unavailable.');
    const page=await response.json();
    return {...normalizeIssues(page),next:page.nextPageToken || null};
  },
  getRecentIssues: async ({ context }) => {
    const project = projectFrom(context);
    const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(recentIssuesRequest(project.id))
    });
    if (!response.ok) throw new Error(`Could not load Jira work items (HTTP ${response.status}). Check project access.`);
    return normalizeIssues(await response.json());
  },
  getSetup: async ({ context }) => { const project = projectFrom(context); return { projectKey: project.key, issueTypes: await issueTypes(project.id) }; },
  getFields: async ({ payload, context }) => {
    const project = projectFrom(context);
    const typeId = String(payload?.issueType ?? '');
    if (!(await issueTypes(project.id)).some((type) => type.id === typeId)) throw new Error('Select an available issue type.');
    return fieldOptions(await createFields(project.id, typeId));
  },
  searchAssignees: async ({ payload, context }) => {
    const project = projectFrom(context);
    const query = typeof payload?.query === 'string' ? payload.query.trim() : '';
    if (query.length < 2 || query.length > 100) throw new Error('Enter at least two characters to search.');
    const users = await jiraGet(route`/rest/api/3/user/assignable/search?project=${project.key}&query=${query}&maxResults=50`, 'Could not search assignable users');
    return users.filter((u) => u.accountId && u.active !== false).map((u) => ({ accountId: u.accountId, displayName: u.displayName }));
  },
  submitChange: async ({ payload, context }) => {
    const project = projectFrom(context);
    const original = validateChange(payload);
    const [workflow, automation] = await Promise.all([loadWorkflow(project.id), projectAutomation(project.id)]);
    const { change, rule } = applyWorkflow(original, workflow, automation);
    const types = await issueTypes(project.id);
    if (!types.some((type) => type.id === change.issueType)) throw new Error('Choose an available issue type in this project.');
    if (rule?.tasks.length) {
      const data = await jiraGet(route`/rest/api/3/issue/createmeta/${project.id}/issuetypes?maxResults=100`, 'Could not verify the configured subtask type');
      if (!(data.issueTypes ?? data.values ?? []).some(type => type.subtask && type.id === rule.subtaskType)) {
        return { status: 'rejected', message: 'The configured subtask type is unavailable. Ask a project admin to update the service rule before submitting.' };
      }
    }
    const fields = await createFields(project.id, change.issueType);
    const options = fieldOptions(fields);
    if (change.deadline && !options.dueDateAvailable) return { status: 'rejected', message: 'Due date is not available on this Jira create screen.' };
    if (change.assignee && !options.assigneeAvailable) return { status: 'rejected', message: 'Assignee is not available on this Jira create screen.' };
    if (change.priority && !options.priorities.some((p) => p.id === change.priority)) return { status: 'rejected', message: 'Choose a priority available for this issue type.' };
    const reference = changeReference(payload?.changeReference);
    if (payload?.changeReference && !reference) return { status: 'rejected', message: 'Use 3 to 64 letters, digits or hyphens for the change ID.' };
    const supportsLabels = fields.some(field => (field.fieldId ?? field.key) === 'labels');
    if (reference && !supportsLabels) return { status: 'rejected', message: 'Add Labels to this Jira issue type’s create screen to use a cross-channel change ID.' };
    let duplicateReview;
    try { duplicateReview = await scanProjectDuplicates(api.asUser(), project.id, change.summary, undefined, reference); }
    catch { return { status: 'rejected', message: 'Could not check Jira for duplicate candidates. Try submitting again after Jira search is available.' }; }
    const fingerprint = createHash('sha256').update(JSON.stringify(duplicateReview.matches.map(item => item.key).sort())).digest('hex');
    if (duplicateReview.matches.length && payload?.duplicateReview !== fingerprint) {
      return { status: 'review-duplicates', matches: duplicateReview.matches, fingerprint };
    }
    const issuePayload = buildIssuePayload(project.id, change);
    if (supportsLabels) issuePayload.fields.labels = ['changelens-source-form', ...(reference ? [`cl-change-${reference}`] : [])];
    let response;
    try {
      response = await api.asUser().requestJira(route`/rest/api/3/issue`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(issuePayload) });
    } catch { return { status: 'unknown', message: 'The result could not be confirmed. Check Jira for the issue before submitting again.' }; }
    if (response.status >= 500) return { status: 'unknown', message: 'Jira did not confirm the result. Check Jira before submitting again.' };
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const details = [...(data.errorMessages ?? []), ...Object.values(data.errors ?? {})].join(' ');
      return { status: 'rejected', message: `Jira rejected the request (HTTP ${response.status}). ${details || 'Check permissions and required project fields.'}` };
    }
    const data = await response.json().catch(() => ({}));
    if (!data.key) return { status: 'unknown', message: 'Jira did not return an issue key. Check Jira before submitting again.' };
    try { await indexDuplicateIssue(project.id, data.id, change.summary, reference); }
    catch { console.warn('ChangeLens could not record the durable duplicate index for a created form issue.'); }
    const tasks = await runConfiguredTasks(rule, async summary => {
      const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(buildSubtask(project.id, data.key, { issueType: rule.subtaskType, summary }))
      });
      if (response.status !== 201) return null;
      const child = await response.json();
      return typeof child.key === 'string' ? child.key : null;
    });
    return { status: 'created', issueKey: data.key, tasks };
  }
};
export const handler = makeResolver(guardedOperations(operations));
