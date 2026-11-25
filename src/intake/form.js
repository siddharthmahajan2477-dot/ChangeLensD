export function validateChange(input) {
  const read = (key, max, required = false) => {
    if (typeof input?.[key] !== 'string') throw new Error(`Invalid ${key}.`);
    const value = input[key].trim();
    if (required && !value) throw new Error(`${key} is required.`);
    if (value.length > max) throw new Error(`${key} is too long.`);
    return value;
  };
  const issueType = read('issueType', 50, true);
  const priority = read('priority', 50);
  const deadline = read('deadline', 10);
  if (!/^\d+$/.test(issueType) || (priority && !/^\d+$/.test(priority))) throw new Error('Invalid issue type or priority.');
  if (deadline) {
    const date = new Date(`${deadline}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== deadline) throw new Error('Invalid due date.');
  }
  return { issueType, priority, assignee: read('assignee', 256), summary: read('summary', 255, true), service: read('service', 200, true), reason: read('reason', 4000, true), evidence: read('evidence', 2000), deadline };
}
export function buildIssuePayload(projectId, change) {
  const lines = [['Affected service', change.service], ['Reason and context', change.reason], ['Evidence references', change.evidence || 'Not provided']];
  const fields = { project: { id: String(projectId) }, issuetype: { id: change.issueType }, summary: change.summary, description: { type: 'doc', version: 1, content: lines.map(([label, value]) => ({ type: 'paragraph', content: [{ type: 'text', text: `${label}: ${value}` }] })) } };
  if (change.deadline) fields.duedate = change.deadline;
  if (change.assignee) fields.assignee = { accountId: change.assignee };
  if (change.priority) fields.priority = { id: change.priority };
  return { fields };
}
