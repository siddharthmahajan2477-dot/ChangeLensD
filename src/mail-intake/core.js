const numericId = (value) => typeof value === 'string' && /^\d{1,20}$/.test(value);
export function validateConfig(input) {
  if (!input || typeof input.enabled !== 'boolean') throw new Error('Choose enabled or disabled.');
  if (input.scope !== 'all-created-in-project') throw new Error('Explicit project-wide issue intake acknowledgement is required.');
  if (!Array.isArray(input.issueTypeIds) || input.issueTypeIds.length < 1 || input.issueTypeIds.length > 20 || !input.issueTypeIds.every(numericId)) throw new Error('Configure one or more numeric Jira issue type IDs.');
  return { schemaVersion: 1, enabled: input.enabled, scope: input.scope, issueTypeIds: [...new Set(input.issueTypeIds)] };
}
export function canProcess(config, projectId, issue) {
  let rule;
  try { rule = validateConfig(config); } catch { return false; }
  return rule.enabled && numericId(projectId) && issue?.fields?.project?.id === projectId && rule.issueTypeIds.includes(issue?.fields?.issuetype?.id);
}
export function stableReceipt(issueId, projectId) {
  if (!numericId(issueId) || !numericId(projectId)) throw new Error('Invalid Jira identifiers.');
  return { schemaVersion: 1, issueId, projectId, kind: 'jira-created-issue', origin: 'unknown', state: 'needs-review' };
}
export async function processCreatedIssue(event, adapter) {
  if (event?.eventType !== 'avi:jira:created:issue' || event?.selfGenerated === true) return { status: 'ignored' };
  const issueId = String(event?.issue?.id ?? '');
  if (!numericId(issueId)) return { status: 'ignored' };
  if (!adapter || ['readIssue','readConfig','readReceipt','putReceipt'].some((key) => typeof adapter[key] !== 'function')) throw new TypeError('An authorized Jira adapter is required.');
  const issue = await adapter.readIssue(issueId);
  const projectId = issue?.fields?.project?.id;
  if (String(issue?.id ?? '') !== issueId || !numericId(projectId)) throw new Error('Jira issue or project context unavailable.');
  const config = await adapter.readConfig(projectId);
  if (!canProcess(config, projectId, issue)) return { status: 'ignored' };
  const receipt = stableReceipt(issueId, projectId);
  const existing = await adapter.readReceipt(issueId);
  if (existing !== null) {
    if (Object.keys(receipt).some((key) => existing?.[key] !== receipt[key]) || Object.keys(existing ?? {}).length !== Object.keys(receipt).length) return { status: 'conflict' };
    return { status: 'already-recorded' };
  }
  // Replayed duplicate deliveries write the same stable data to one property.
  // Jira has no atomic create-if-absent; a concurrent conflicting writer can race.
  await adapter.putReceipt(issueId, receipt);
  return { status: 'recorded' };
}
