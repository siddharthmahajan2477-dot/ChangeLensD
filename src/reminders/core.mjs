import { createHash } from 'node:crypto';
import { planReminder } from './planner.mjs';
const digest = (text) => createHash('sha256').update(text).digest('hex');
export function subscriptionKey(accountId,projectId) {
  if (typeof accountId !== 'string' || !accountId.trim() || accountId.length > 256 || !/^\d{1,20}$/.test(String(projectId))) throw new TypeError('Invalid account or project.');
  return `cl-reminder-sub:${digest(JSON.stringify([accountId,String(projectId)]))}`;
}
export function reservationKey(token) { return `cl-reminder-attempt:${digest(token)}`; }
export const attemptPrefix = (accountId, projectId) => `cl-reminder-history:${digest(JSON.stringify([accountId, projectId]))}:`;
export function validateSettings({ enabled, timeZone, windowDays, escalationRecipient = '' } = {}) {
  if (typeof enabled !== 'boolean' || typeof timeZone !== 'string' || !timeZone.trim() || timeZone.length > 100 || !Number.isInteger(windowDays) || windowDays < 0 || windowDays > 30) throw new TypeError('Invalid reminder settings.');
  try { new Intl.DateTimeFormat('en-US',{timeZone}).format(new Date()); } catch { throw new TypeError('Invalid timezone.'); }
  if (typeof escalationRecipient !== 'string' || (escalationRecipient && !/^[A-Za-z0-9:_-]{1,128}$/.test(escalationRecipient))) {
    throw new TypeError('Enter a Jira approver account ID for escalation.');
  }
  return { enabled, timeZone, windowDays, escalationRecipient };
}
export function validateSubscription(value) {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid subscription.');
  const settings = validateSettings(value);
  const accountId = value.accountId; const projectId = String(value.projectId ?? '');
  subscriptionKey(accountId,projectId);
  return { ...settings, accountId, projectId };
}
/** Injected adapters; only the user who opted in is used for Jira reads and mail. */
export async function processSubscription(value, adapters, now) {
  let subscription;
  try { subscription = validateSubscription(value); } catch { return {status:'skipped', reason:'invalid-subscription'}; }
  if (!subscription.enabled) return {status:'skipped',reason:'disabled'};
  for (const name of ['listIssues','getIssue','getSubscription','reserve','notify','record']) if (typeof adapters?.[name] !== 'function') throw new TypeError(`Missing ${name} adapter.`);
  const result={status:'processed',examined:0,queued:0,unknown:0,skipped:0,partial:false};
  let listing;
  try { listing=await adapters.listIssues(subscription); } catch { return {status:'unavailable',reason:'issue-list-failed'}; }
  if (!listing || !Array.isArray(listing.issues)) return {status:'unavailable',reason:'invalid-issue-list'};
  result.partial=listing.partial !== false;
  for (const issue of listing.issues.slice(0,10)) {
    result.examined++;
    const policy={enabled:true,allowedProjectIds:[subscription.projectId],policyId:'self-reminder-v1',windowDays:subscription.windowDays,timeZone:subscription.timeZone};
    let plan=planReminder({issue,policy,now});
    if (plan.status !== 'eligible' || plan.assigneeId !== subscription.accountId) { result.skipped++; continue; }
    let current, active;
    try { [current,active]=await Promise.all([adapters.getIssue(subscription,plan.issueKey),adapters.getSubscription(subscription)]); }
    catch { result.unknown++; continue; }
    if (!active || active.enabled !== true || active.accountId !== subscription.accountId || active.projectId !== subscription.projectId || active.timeZone !== subscription.timeZone || active.windowDays !== subscription.windowDays) {result.skipped++;continue;}
    const fresh=planReminder({issue:current,policy,now});
    if (fresh.status !== 'eligible' || fresh.token !== plan.token || fresh.assigneeId !== subscription.accountId) {result.skipped++;continue;}
    if (subscription.escalationRecipient && active.escalationRecipient === subscription.escalationRecipient &&
        fresh.daysRemaining <= -3 && adapters.escalate) {
      try { await adapters.escalate(subscription, fresh); } catch { result.unknown++; }
    }
    const key=reservationKey(plan.token + ':' + subscription.accountId);
    try { await adapters.reserve(key,{status:'reserved',createdAt:now.toISOString()}); }
    catch { result.unknown++; continue; } // FAIL_IF_EXISTS or storage error: never send.
    if (adapters.journal) {
      try { await adapters.journal(subscription, plan, { status: 'unconfirmed', createdAt: now.toISOString() }); }
      catch { result.unknown++; continue; }
    }
    let notification='unknown';
    try {
      // Last-moment access, assignee and opt-in re-check; still not atomic with Jira.
      [current,active]=await Promise.all([adapters.getIssue(subscription,plan.issueKey),adapters.getSubscription(subscription)]);
      const last=planReminder({issue:current,policy,now});
      if (!active || active.enabled!==true || active.accountId!==subscription.accountId || active.projectId!==subscription.projectId || active.timeZone!==subscription.timeZone || active.windowDays!==subscription.windowDays || last.status!=='eligible' || last.token!==plan.token || last.assigneeId!==subscription.accountId) notification='cancelled';
      else {
        const status = await adapters.notify(subscription,plan.issueKey);
        notification = status === 204 ? 'queued' : status === 429 ? 'rate-limited' : 'unknown';
      }
    } catch { notification='unknown'; }
    try { await adapters.record(key,{status:notification,createdAt:now.toISOString()}); } catch { result.unknown++; continue; }
    if (adapters.journal) {
      try { await adapters.journal(subscription, plan, { status: notification, createdAt: now.toISOString() }); }
      catch { result.unknown++; }
    }
    if (notification==='queued') result.queued++; else if (notification==='cancelled') result.skipped++; else result.unknown++;
  }
  if (listing.issues.length>10) result.partial=true;
  return result;
}
