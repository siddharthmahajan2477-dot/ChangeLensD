/**
 * Reads the current issue's direct subtasks using the invoking user's Jira access.
 * This is bounded task visibility, not a complete organization-wide work graph.
 */
export async function readActionTracking({ rootKey, fetchIssue, maxActions = 20 }) {
  if (typeof rootKey !== 'string' || !/^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(rootKey) || typeof fetchIssue !== 'function') throw new TypeError('A trusted issue key and read adapter are required.');
  if (!Number.isInteger(maxActions) || maxActions < 1 || maxActions > 50) throw new RangeError('Invalid action limit.');
  const parent = await fetchIssue(rootKey);
  if (!parent || !Array.isArray(parent.fields?.subtasks)) return { status: 'unknown', reason: 'subtasks-unavailable', actions: [] };
  const entries = parent.fields.subtasks;
  const actions = await Promise.all(entries.slice(0, maxActions).map(async (item) => {
    const key = typeof item?.key === 'string' ? item.key : null;
    if (!key || !/^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(key)) return { key: null, available: false };
    try {
      const issue = await fetchIssue(key);
      if (issue?.key !== key || !issue.fields) return { key, available: false };
      const fields = issue.fields;
      return { key, available: true, summary: fields.summary ?? null, status: fields.status?.name ?? null, assignee: fields.assignee?.displayName ?? null, dueDate: fields.duedate ?? null, updated: fields.updated ?? null };
    } catch { return { key, available: false }; }
  }));
  return { status: 'ok', actions, coverage: { returned: entries.length, shown: actions.length, truncated: entries.length > maxActions, inaccessible: actions.filter((x) => !x.available).length }, note: 'Only direct subtasks visible to the current user are considered; assignee and date can be unavailable. This is not acknowledgement tracking.' };
}
