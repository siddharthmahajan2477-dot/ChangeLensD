export function summarizeIssue(issue) {
  if (!issue || typeof issue.key !== 'string' || !issue.fields || typeof issue.fields !== 'object') throw new Error('Invalid Jira issue response.');
  const f = issue.fields;
  const action = (item, relationship) => ({ key: item.key ?? '', summary: item.fields?.summary ?? 'Summary unavailable', status: item.fields?.status?.name ?? 'Unknown', relationship });
  const subtasksAvailable = Array.isArray(f.subtasks);
  const linksAvailable = Array.isArray(f.issuelinks);
  const subtasks = subtasksAvailable ? f.subtasks.map((item) => action(item, 'Subtask')) : [];
  const links = linksAvailable ? f.issuelinks.flatMap((link) => {
    const related = link.outwardIssue ?? link.inwardIssue;
    if (!related) return [];
    const label = link.outwardIssue ? link.type?.outward : link.type?.inward;
    return [action(related, label ?? 'Linked issue')];
  }) : [];
  return { ...(f.status?.statusCategory?.key ? {done:f.status.statusCategory.key === 'done'} : {}), key: issue.key, summary: f.summary ?? 'Summary unavailable', status: f.status?.name ?? 'Unknown', assignee: f.assignee?.displayName ?? 'Unassigned or unavailable', dueDate: f.duedate ?? 'Not set or unavailable', subtasks, links, subtasksAvailable, linksAvailable };
}
