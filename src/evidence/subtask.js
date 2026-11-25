export function validateSubtask(input) {
  const type = typeof input?.issueType === 'string' ? input.issueType : '';
  const summary = typeof input?.summary === 'string' ? input.summary.trim() : '';
  const owner = typeof input?.assignee === 'string' ? input.assignee.trim() : '';
  const dueDate = typeof input?.dueDate === 'string' ? input.dueDate.trim() : '';
  if (!/^\d+$/.test(type) || !summary || summary.length > 255 || owner.length > 256) throw new Error('Choose a subtask type and provide a valid summary and owner.');
  if (dueDate) {
    const date = new Date(`${dueDate}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== dueDate) throw new Error('Invalid subtask due date.');
  }
  return { issueType: type, summary, assignee: owner, dueDate };
}
export function buildSubtask(projectId, parentKey, subtask) {
  const fields = { project: { id: String(projectId) }, parent: { key: parentKey }, issuetype: { id: subtask.issueType }, summary: subtask.summary };
  if (subtask.assignee) fields.assignee = { accountId: subtask.assignee };
  if (subtask.dueDate) fields.duedate = subtask.dueDate;
  return { fields };
}
