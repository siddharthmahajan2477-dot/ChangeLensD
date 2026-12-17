export function activityWindow(timeZone, now = new Date(), range, firstIssueAt) {
  const lengths = new Map([['week', 7], ['month', 30], ['year', 365]]);
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 100) {
    throw new Error('Choose a valid time zone.');
  }
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const dayStart = instant => {
    const parts = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]));
    return Date.parse(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`);
  };
  const today = dayStart(now);
  const length = range === 'since' ? 1 + (today - dayStart(new Date(firstIssueAt))) / 86400000 :
    range === undefined ? 28 : lengths.get(range);
  if (!Number.isSafeInteger(length) || length < 1) throw new Error('Choose a supported activity range.');
  const dates = Array.from({ length }, (_, index) => new Date(today - (length - 1 - index) * 86400000).toISOString().slice(0, 10));
  return { dates, format };
}

export function projectActivity(data, window) {
  if (!Array.isArray(data?.issues)) throw new Error('Jira returned an invalid issue list.');
  let complete = data.isLast === true && !data.nextPageToken;
  const byDate = new Map(window.dates.map(date => [date, { issues: new Map(), state: 0 }]));
  for (const issue of data.issues) {
    const key = issue?.key;
    const created = issue?.fields?.created;
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key ?? '') || typeof created !== 'string' ||
        !/(?:Z|[+-]\d{2}:?\d{2})$/.test(created)) {
      complete = false;
      continue;
    }
    const timestamp = Date.parse(created);
    if (!Number.isFinite(timestamp)) {
      complete = false;
      continue;
    }
    const parts = Object.fromEntries(window.format.formatToParts(timestamp).map(({ type, value }) => [type, value]));
    const day = byDate.get(`${parts.year}-${parts.month}-${parts.day}`);
    if (!day) continue;
    day.issues.set(key, { key, summary: issue.fields.summary || 'Summary unavailable' });
    const category = issue.fields.status?.statusCategory?.key;
    const state = category === 'done' ? 1 : (category === 'new' || category === 'indeterminate') ? 2 : 3;
    day.state = Math.max(day.state, state);
  }

  const jiraStates = ['empty', 'completed', 'open', 'unknown'];
  return {
    complete,
    days: Array.from(byDate, ([date, { issues, state }]) => ({
      date,
      count: complete ? issues.size : null,
      observedCount: issues.size,
      status: complete && !issues.size ? 'empty' : 'unknown',
      coverage: complete ? 'complete' : 'partial',
      jiraState: complete ? jiraStates[state] : 'unknown',
      issues: [...issues.values()]
    }))
  };
}
