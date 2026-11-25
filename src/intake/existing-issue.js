/** Manual lookup of a Jira issue that may have arrived from email.
 * The user-supplied key is untrusted; the project context is supplied by Forge.
 * This does not write to Jira or assert an email origin.
 */
export function parseIssueKey(value) {
  if (typeof value !== 'string') throw new TypeError('Enter a Jira work item key.');
  const key = value.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,49}-[1-9]\d{0,14}$/.test(key)) throw new TypeError('Enter a valid Jira work item key.');
  return key;
}
const safeText = (v, n=300) => typeof v === 'string' && v.trim() ? v.slice(0,n) : null;
export async function lookupExistingIssue({ issueKey, projectId }, { requestIssue }) {
  if (typeof requestIssue !== 'function') throw new TypeError('A Jira request adapter is required.');
  const project = String(projectId ?? '');
  if (!/^\d{1,20}$/.test(project)) return {status:'unavailable', message:'Project context unavailable. Open this page from a Jira project.'};
  let key;
  try { key = parseIssueKey(issueKey); } catch { return {status:'invalid', message:'Enter a valid Jira work item key.'}; }
  // Keep authorization exceptions unhandled so Forge can initiate consent when appropriate.
  const response = await requestIssue(key);
  if ([401,403,404].includes(response.status)) return {status:'unavailable', message:'Work item not found or not accessible in this project.'};
  if (!response.ok) return {status:'unavailable', message:`Jira could not provide this work item (HTTP ${response.status}).`};
  let issue;
  try { issue = await response.json(); } catch { return {status:'unavailable', message:'Jira returned an unreadable response.'}; }
  if (!issue || String(issue.fields?.project?.id ?? '') !== project) return {status:'unavailable', message:'Work item not found or not accessible in this project.'};
  let returnedKey;
  try { returnedKey = parseIssueKey(issue.key); } catch { return {status:'unavailable', message:'Jira returned an invalid work item.'}; }
  const attachments = issue.fields?.attachment;
  return {status:'found', issue:{ key:returnedKey, summary:safeText(issue.fields?.summary), status:safeText(issue.fields?.status?.name), assignee:safeText(issue.fields?.assignee?.displayName), created:safeText(issue.fields?.created), attachmentCount:Array.isArray(attachments) ? attachments.length : null }, source:'Jira work item (origin not verified)', note:'No new Jira work item was created. Open it in Jira to use its ChangeLens panel; verify email origin and attachments in Jira.'};
}
