/** Read-only summary derived only from fields Jira returned to the current user. */
export function validateIssueKey(value) {
  if (typeof value !== 'string') throw new TypeError('A Jira issue key is required.');
  const key = value.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,49}-[1-9][0-9]{0,14}$/.test(key)) throw new TypeError('Enter a valid Jira issue key.');
  return key;
}
const text = (value, limit = 500) => typeof value === 'string' && value.trim() ? value.slice(0, limit) : null;
export function summarizeIssue(data) {
  if (!data || typeof data !== 'object' || typeof data.key !== 'string' || !data.fields || typeof data.fields !== 'object') throw new TypeError('Jira returned an invalid issue response.');
  const fields = data.fields;
  const issueLinks = Array.isArray(fields.issuelinks) ? fields.issuelinks : null;
  const subtasks = Array.isArray(fields.subtasks) ? fields.subtasks : null;
  return {
    issueKey: data.key,
    summary: text(fields.summary),
    status: text(fields.status?.name),
    owner: text(fields.assignee?.displayName),
    priority: text(fields.priority?.name),
    dueDate: text(fields.duedate),
    updatedAt: text(fields.updated),
    links: issueLinks ? issueLinks.slice(0, 20).flatMap((link) => {
      const issue = link?.outwardIssue ?? link?.inwardIssue;
      if (!issue || typeof issue.key !== 'string') return [];
      return [{ issueKey: issue.key, relationship: text(link.outwardIssue ? link.type?.outward : link.type?.inward), status: text(issue.fields?.status?.name) }];
    }) : null,
    subtasks: subtasks ? subtasks.slice(0, 20).filter((task) => typeof task?.key === 'string').map((task) => ({ issueKey: task.key, summary: text(task.fields?.summary), status: text(task.fields?.status?.name) })) : null,
    coverage: {
      linkedIssuesReturned: issueLinks?.length ?? null,
      subtasksReturned: subtasks?.length ?? null,
      truncated: Boolean((issueLinks && issueLinks.length > 20) || (subtasks && subtasks.length > 20)),
      note: 'Only Jira data available to the invoking user is shown; null means unavailable, not a pass or absence. Links are not exhaustive dependency discovery. No release decision or test verification is inferred.'
    }
  };
}
/** Request adapter is injected to keep HTTP authorization outside test logic. */
export async function getIssueContext(payload, requestIssue) {
  let key;
  try { key = validateIssueKey(payload?.issueKey); }
  catch { return { ok: false, error: 'invalid_issue_key', message: 'Provide a valid Jira issue key.' }; }
  if (typeof requestIssue !== 'function') throw new TypeError('A Jira request adapter is required.');
  let response;
  try { response = await requestIssue(key); }
  catch { return { ok: false, error: 'request_failed', message: 'Jira could not be reached with the current user context. No issue data is available.' }; }
  if (response.status === 401 || response.status === 403 || response.status === 404) return { ok: false, error: 'unavailable', message: 'Issue not found or not accessible to the current user.' };
  if (!response.ok) return { ok: false, error: 'request_failed', message: `Jira could not provide issue context (HTTP ${response.status}).` };
  try {
    const data = await response.json();
    return { ok: true, source: 'Jira as the current user', issue: summarizeIssue(data) };
  } catch { return { ok: false, error: 'invalid_response', message: 'Jira returned an unreadable issue response.' }; }
}
