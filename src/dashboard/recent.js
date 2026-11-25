export function recentIssuesRequest(projectId) {
  const id = String(projectId);
  if (!/^\d+$/.test(id)) throw new Error('Invalid project context.');
  return { jql: `project = ${id} ORDER BY updated DESC`, fields: ['summary', 'status', 'assignee', 'priority', 'duedate', 'updated'], maxResults: 20 };
}
export function normalizeIssues(data) {
  if (!data || !Array.isArray(data.issues)) throw new Error('Jira returned an invalid issue list.');
  return { issues: data.issues.map((issue) => ({
    key: String(issue.key ?? ''), summary: issue.fields?.summary ?? 'Summary unavailable',
    status: issue.fields?.status?.name ?? 'Unknown', assignee: issue.fields?.assignee?.displayName ?? 'Unassigned or unavailable',
    priority: issue.fields?.priority?.name ?? 'Unknown', dueDate: issue.fields?.duedate ?? 'Not set or unavailable', updated: issue.fields?.updated ?? null
  })), hasMore: Boolean(data.nextPageToken) };
}
