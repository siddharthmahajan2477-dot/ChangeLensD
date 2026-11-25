export function summarizeProjectWork(data, today, accountId) {
  if (!Array.isArray(data?.issues)) throw new Error('Invalid Jira results.');
  const rows = data.issues.map(({ key, fields = {} }) => {
    const category = fields.status?.statusCategory?.key;
    const done = category === 'done';
    const serviceLine = fields.description?.content?.[0]?.content?.[0]?.text;
    const service = typeof serviceLine === 'string' && serviceLine.startsWith('Affected service: ')
      ? serviceLine.slice(18,218).trim() || null : null;
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(fields.duedate ?? '') ? fields.duedate : null;
    return {
      key, summary: fields.summary ?? '', status: fields.status?.name ?? 'Unknown',
      assignee: fields.assignee?.displayName ?? null, dueDate,
      ...(accountId ? { service, isMine: fields.assignee?.accountId ? fields.assignee.accountId === accountId : null } : {}),
      done: ['done', 'new', 'indeterminate'].includes(category) ? done : null,
      overdue: Boolean(['new', 'indeterminate'].includes(category) && dueDate && dueDate < today)
    };
  });
  const counts = {
    observed: rows.length,
    completed: rows.filter(row => row.done === true).length,
    overdue: rows.filter(row => row.overdue).length,
    unassigned: rows.filter(row => row.done === false && !row.assignee).length,
    unknownStatus: rows.filter(row => row.done === null).length
  };
  return { counts, rows, complete: data.isLast === true && !data.nextPageToken };
}

export function consumerCandidates(root) {
  if (!Array.isArray(root?.fields?.issuelinks)) return null;
  const candidates = new Map();
  for (const link of root.fields.issuelinks) {
    for (const [issue, direction] of [[link.outwardIssue, 'outward'], [link.inwardIssue, 'inward']]) {
      if (/^[A-Z][A-Z0-9_]*-\d+$/.test(issue?.key ?? '') && issue.key !== root.key) {
        const labels = candidates.get(issue.key) ?? new Set();
        if (typeof link.type?.[direction] === 'string') labels.add(link.type[direction]);
        candidates.set(issue.key, labels);
      }
    }
  }
  return [...candidates].map(([key, labels]) => ({ key, labels: [...labels] }));
}
