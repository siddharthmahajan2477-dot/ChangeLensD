/** Deterministic reminder planning. Callers supply authorized issue data and an actual clock. */
function dateOrdinal(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.valueOf()) || d.toISOString().slice(0,10) !== value) return null;
  return Math.floor(d.valueOf() / 86400000);
}
export function localDate(now, timeZone) {
  if (!(now instanceof Date) || Number.isNaN(now.valueOf())) throw new TypeError('A valid clock instant is required.');
  const fields = new Intl.DateTimeFormat('en-CA', {timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const pick=(part)=>fields.find((field)=>field.type===part)?.value;
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}
export function planReminder({ issue, policy, now } = {}) {
  if (policy?.enabled !== true) return { status: 'skipped', reason:'disabled' };
  if (!Array.isArray(policy.allowedProjectIds) || !policy.allowedProjectIds.every((id)=>typeof id==='string' && /^\d+$/.test(id)) || typeof policy.policyId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(policy.policyId) || !Number.isInteger(policy.windowDays) || policy.windowDays < 0 || policy.windowDays > 90) return {status:'unknown',reason:'invalid-policy'};
  if (typeof policy.timeZone !== 'string' || !policy.timeZone.trim()) return {status:'unknown',reason:'invalid-timezone'};
  let date; try { date=localDate(now,policy.timeZone); } catch { return {status:'unknown',reason:'invalid-clock-or-timezone'}; }
  const projectId=issue?.projectId;
  if (typeof projectId !== 'string' || !/^\d+$/.test(projectId)) return {status:'unknown',reason:'missing-project'};
  if (!policy.allowedProjectIds.includes(projectId)) return {status:'skipped',reason:'project-not-enabled'};
  if (typeof issue.id !== 'string' || !/^\d+$/.test(issue.id) || typeof issue.key !== 'string' || !/^[A-Z][A-Z0-9_]*-\d+$/.test(issue.key)) return {status:'unknown',reason:'invalid-issue'};
  if (!['new','indeterminate','done'].includes(issue.statusCategory)) return {status:'unknown',reason:'missing-status'};
  if (issue.statusCategory==='done') return {status:'skipped',reason:'done'};
  if (typeof issue.assigneeId !== 'string' || !issue.assigneeId.trim()) return {status:'unknown',reason:'missing-assignee'};
  const due = dateOrdinal(issue.dueDate); const today = dateOrdinal(date);
  if (due === null || today === null) return {status:'unknown',reason:'missing-or-invalid-due-date'};
  const daysRemaining=due-today;
  if (daysRemaining > policy.windowDays) return {status:'skipped',reason:'outside-window'};
  // A single work item, policy, due date and local calendar date define a reminder attempt.
  // Encoding produces deterministic key components without taking identifiers from the UI.
  const token = [policy.policyId, projectId, issue.id, issue.dueDate, date].map(encodeURIComponent).join(':');
  return {status:'eligible', token, issueId:issue.id, issueKey:issue.key, projectId, assigneeId:issue.assigneeId, dueDate:issue.dueDate, localDate:date, daysRemaining};
}
