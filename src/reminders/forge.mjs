import {canAutomate} from '../config/automation-forge.js';
import {editSnapshot} from '../backend/edit-catalog.js';
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { subscriptionKey, validateSettings, validateSubscription, processSubscription, attemptPrefix } from './core.mjs';
import { planReminder } from './planner.mjs';
import { createHash } from 'node:crypto';
import { validateWorkflow } from '../config/workflow.js';
import { scanExceptions } from './exception-followup.js';

async function escalationAllowed(client, projectId, recipient) {
  const response = await client.requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-workflow-v1`);
  return response.ok && validateWorkflow((await response.json()).value).approvers.includes(recipient);
}

function trustedContext(context) {
  const accountId=context?.accountId; const projectId=String(context?.extension?.project?.id ?? '');
  subscriptionKey(accountId,projectId);
  return {accountId,projectId};
}
async function requireProjectAccess(projectId) {
  const response=await api.asUser().requestJira(route`/rest/api/3/project/${projectId}`,{headers:{Accept:'application/json'}});
  if (!response.ok) throw new Error('Unable to confirm your Jira project access.');
}
export async function getSelfReminderPreferences({context}) {
  const {accountId,projectId}=trustedContext(context); await requireProjectAccess(projectId);
  const value=await kvs.get(subscriptionKey(accountId,projectId));
  if (!value) return {enabled:false, configured:false};
  const settings=validateSubscription(value);
  if(settings.accountId!==accountId || settings.projectId!==projectId) throw new Error('Stored reminder settings are invalid.');
  return {enabled:settings.enabled,configured:true,timeZone:settings.timeZone,windowDays:settings.windowDays,escalationRecipient:settings.escalationRecipient};
}
export async function setSelfReminderPreferences({payload,context}) {
  const {accountId,projectId}=trustedContext(context); await requireProjectAccess(projectId);
  const settings=validateSettings(payload);
  if (settings.enabled && settings.escalationRecipient &&
      !(await escalationAllowed(api.asUser(), projectId, settings.escalationRecipient))) throw new Error('Select a configured project approver.');
  // Only the trusted current user and current project are used, never user-selected IDs.
  const previous=await kvs.get(subscriptionKey(accountId,projectId));
  const comparable=value=>value && [value.enabled,value.timeZone,value.windowDays,value.escalationRecipient || null];
  await kvs.set(subscriptionKey(accountId,projectId),{...settings,accountId,projectId});
  return {status:'saved',enabled:settings.enabled,[editSnapshot]:{before:comparable(previous) ?? null,after:comparable(settings)}};
}
function mapIssue(issue) {
  const f=issue?.fields ?? {};
  return {id:String(issue?.id ?? ''),key:issue?.key,projectId:String(f.project?.id ?? ''),assigneeId:f.assignee?.accountId,dueDate:f.duedate,statusCategory:f.status?.statusCategory?.key};
}
function issueGetter(subscription,key) {
  return api.asUser(subscription.accountId).requestJira(route`/rest/api/3/issue/${key}?fields=project,assignee,duedate,status`,{headers:{Accept:'application/json'}});
}
const adapters={
  listIssues:async(subscription)=> {
    // Numeric project ID is derived only from trusted subscription creation.
    const jql=`project = ${subscription.projectId} AND assignee = currentUser() AND duedate IS NOT EMPTY AND statusCategory != Done ORDER BY duedate ASC`;
    const response=await api.asUser(subscription.accountId).requestJira(route`/rest/api/3/search/jql`,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({jql,fields:['project','assignee','duedate','status'],maxResults:10})});
    if(!response.ok) throw new Error('Jira search unavailable.');
    const body=await response.json();
    if(!Array.isArray(body.issues)) throw new Error('Invalid Jira response.');
    // Lack of an explicit isLast does not prove complete coverage.
    return {issues:body.issues.map(mapIssue),partial:body.isLast!==true || Boolean(body.nextPageToken)};
  },
  getIssue:async(subscription,key)=> { const response=await issueGetter(subscription,key); if(!response.ok) throw new Error('Jira issue unavailable.'); return mapIssue(await response.json()); },
  getSubscription:(subscription)=>kvs.get(subscriptionKey(subscription.accountId,subscription.projectId)),
  reserve:(key,value)=>kvs.set(key,value,{keyPolicy:'FAIL_IF_EXISTS'}),
  notify:async(subscription,key)=> {
    const payload={subject:`ChangeLens: review ${key}`,textBody:`Please review Jira issue ${key}. Open Jira for the current status and due date.`,to:{users:[{accountId:subscription.accountId}],assignee:false,reporter:false,watchers:false,voters:false}};
    const response=await api.asUser(subscription.accountId).requestJira(route`/rest/api/3/issue/${key}/notify`,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(payload)});
    return response.status;
  },
  record:(key,value)=>kvs.set(key,value),
  escalate: async (subscription, plan) => {
    const { accountId, projectId, escalationRecipient } = subscription;
    const client = api.asUser(accountId);
    if (!(await escalationAllowed(client, projectId, escalationRecipient))) return;
    const active = await kvs.get(subscriptionKey(accountId, projectId));
    if (!active?.enabled || active.escalationRecipient !== escalationRecipient) return;
    const hash = createHash('sha256').update(JSON.stringify([plan.issueId, plan.dueDate, escalationRecipient])).digest('hex');
    const key = `cl-scheduled-escalation:${hash}`;
    try { await kvs.set(key, { status: 'unconfirmed' }, { keyPolicy: 'FAIL_IF_EXISTS' }); }
    catch { return; }
    const latestResponse = await issueGetter(subscription, plan.issueKey);
    if (!latestResponse.ok) { await kvs.set(key, { status: 'cancelled' }); return; }
    const latest = mapIssue(await latestResponse.json());
    const stillActive = await kvs.get(subscriptionKey(accountId, projectId));
    if (latest.id !== plan.issueId || latest.projectId !== projectId || latest.assigneeId !== accountId ||
        latest.dueDate !== plan.dueDate || !['new', 'indeterminate'].includes(latest.statusCategory) ||
        !stillActive?.enabled || stillActive.escalationRecipient !== escalationRecipient) {
      await kvs.set(key, { status: 'cancelled' });
      return;
    }
    // The notification has not started, so pausing should not consume this attempt.
    if (!await canAutomate(projectId, 'reminders').catch(() => false)) {
      await kvs.delete(key);
      return;
    }
    const response = await client.requestJira(route`/rest/api/3/issue/${plan.issueKey}/notify`, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: `ChangeLens: overdue Jira issue ${plan.issueKey}`,
        textBody: `Please review overdue work on ${plan.issueKey} in Jira.`,
        to: { users: [{ accountId: escalationRecipient }], assignee: false, reporter: false, voters: false, watchers: false }
      })
    });
    await kvs.set(key, { status: response.status === 204 ? 'queued' : 'unconfirmed' });
  },
  journal: (sub, plan, record) => {
    const token = createHash('sha256').update(plan.token).digest('hex');
    return kvs.set(`${attemptPrefix(sub.accountId,sub.projectId)}${record.createdAt}:${token}`,
      { ...record, issueKey: plan.issueKey, localDate: plan.localDate, token }, { ttl: { unit: 'DAYS', value: 14 } });
  }
};

function historyPrefix(context) {
  const { accountId, projectId } = trustedContext(context);
  return { accountId, projectId, prefix: attemptPrefix(accountId, projectId) };
}
export async function getReminderHistory({ context }) {
  const { projectId, prefix } = historyPrefix(context);
  await requireProjectAccess(projectId);
  const result = await kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(30).getMany();
  const rows = [];
  for (const { key, value } of result.results) {
    if (Date.parse(value.createdAt) < Date.now() - 14 * 86400000 ||
        !/^[A-Z][A-Z0-9_]*-\d+$/.test(value.issueKey ?? '')) continue;
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${value.issueKey}?fields=project`);
    if (response.ok && String((await response.json()).fields?.project?.id) === projectId) {
      const retry = value.status === 'rate-limited' ? await kvs.get(`${key}:retry`) : null;
      rows.push({ id: key.slice(prefix.length), issueKey: value.issueKey, createdAt: value.createdAt,
        status: retry ? retry.status : value.status, canRetry: value.status === 'rate-limited' && !retry });
    }
  }
  return { rows, partial: Boolean(result.nextCursor) };
}

export async function retryRateLimitedReminder({ context, payload }) {
  const { accountId, projectId, prefix } = historyPrefix(context);
  await requireProjectAccess(projectId);
  const id = payload?.id;
  if (typeof id !== 'string' || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z:[a-f0-9]{64}$/.test(id)) throw new Error('Invalid reminder attempt.');
  const key = prefix + id;
  const record = await kvs.get(key);
  if (record?.status !== 'rate-limited' || Date.parse(record.createdAt) < Date.now() - 14 * 86400000) throw new Error('Only a rate-limited attempt can be retried.');
  const subscription = validateSubscription(await kvs.get(subscriptionKey(accountId, projectId)));
  if (!subscription.enabled || subscription.accountId !== accountId || subscription.projectId !== projectId) throw new Error('Reminders must be enabled.');
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${record.issueKey}?fields=project,assignee,duedate,status`);
  if (!response.ok) throw new Error('The Jira issue is unavailable.');
  const plan = planReminder({ issue: mapIssue(await response.json()), now: new Date(), policy: {
    enabled: true, allowedProjectIds: [projectId], policyId: 'self-reminder-v1',
    windowDays: subscription.windowDays, timeZone: subscription.timeZone
  } });
  if (plan.status !== 'eligible' || plan.assigneeId !== accountId ||
      createHash('sha256').update(plan.token).digest('hex') !== record.token) throw new Error('This attempt no longer matches your current assignment or reminder date.');
  const retryKey = `${key}:retry`;
  const options = { ttl: { unit: 'DAYS', value: 14 } };
  await kvs.set(retryKey, { status: 'retry-unconfirmed' }, { ...options, keyPolicy: 'FAIL_IF_EXISTS' });
  let status = 'retry-unconfirmed';
  try { if (await adapters.notify(subscription, record.issueKey) === 204) status = 'queued'; } catch { /* Leave the attempt uncertain. */ }
  await kvs.set(retryKey, { status }, options);
  return { status };
}
/** Forge scheduled trigger: no interactive caller. No recipient IDs originate from event payload. */
export async function runSelfReminders() {
  await scanExceptions().catch(()=>console.warn('Exception follow-up scan unavailable.'));
  const cursorRecord=await kvs.get('cl-reminder-scan-cursor');
  let query=kvs.query().where('key',WhereConditions.beginsWith('cl-reminder-sub:')).limit(5);
  if(typeof cursorRecord?.value==='string' && cursorRecord.value) query=query.cursor(cursorRecord.value);
  let page;
  try { page=await query.getMany(); }
  catch { await kvs.delete('cl-reminder-scan-cursor'); throw new Error('Reminder subscription scan failed; cursor reset for next run.'); }
  const permissions = new Map();
  let processed=0, queued=0, unknown=0, partial=0;
  for (const entry of page.results ?? []) {
    const projectId = String(entry.value?.projectId ?? '');
    if (!permissions.has(projectId)) await canAutomate(projectId, 'reminders')
      .then(allowed => permissions.set(projectId, allowed)).catch(() => permissions.set(projectId, false));
    if (!permissions.get(projectId)) continue;
    const scheduledAdapters = { ...adapters, getSubscription: async subscription =>
      await canAutomate(subscription.projectId, 'reminders') ? adapters.getSubscription(subscription) : null };
    const result=await processSubscription(entry.value,scheduledAdapters,new Date());
    processed++; queued+=result.queued ?? 0; unknown+=result.unknown ?? (result.status==='unavailable'?1:0); if(result.partial) partial++;
  }
  if(page.nextCursor) await kvs.set('cl-reminder-scan-cursor',{value:page.nextCursor}); else await kvs.delete('cl-reminder-scan-cursor');
  // Aggregate operational counts only; never log account IDs, issue content, or messages.
  console.log(JSON.stringify({event:'self-reminder-run',processed,queued,unknown,partial,moreSubscriptions:Boolean(page.nextCursor)}));
}
