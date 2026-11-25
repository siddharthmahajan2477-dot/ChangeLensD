import { activityMap } from '../domain/activity-map.mjs';

export function activityWindow(timeZone, now = new Date()) {
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 100) {
    throw new Error('Choose a valid time zone.');
  }
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const parts = Object.fromEntries(format.formatToParts(now).map(({ type, value }) => [type, value]));
  const today = Date.parse(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`);
  const dates = Array.from({ length: 28 }, (_, index) => new Date(today - (27 - index) * 86400000).toISOString().slice(0, 10));
  return { dates, format };
}

export function projectActivity(data, window, timeZone) {
  if (!Array.isArray(data?.issues)) throw new Error('Jira returned an invalid issue list.');
  let complete = data.isLast === true && !data.nextPageToken;
  const byDate = new Map();
  const records = [];
  const jiraRecords = [];
  for (const issue of data.issues) {
    const key = issue?.key;
    const created = issue?.fields?.created;
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key ?? '') || typeof created !== 'string' ||
        !/(?:Z|[+-]\d{2}:?\d{2})$/.test(created) || !Number.isFinite(Date.parse(created))) {
      complete = false;
      continue;
    }
    const instant = new Date(created);
    const parts = Object.fromEntries(window.format.formatToParts(instant).map(({ type, value }) => [type, value]));
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    if (!byDate.has(date)) byDate.set(date, new Map());
    byDate.get(date).set(key, { key, summary: issue.fields.summary || 'Summary unavailable' });
    records.push({ id: key, at: instant.toISOString(), status: 'unknown' });
    const category = issue.fields?.status?.statusCategory?.key;
    jiraRecords.push({ id: key, at: instant.toISOString(), status: category === 'done' ? 'ready' :
      ['new','indeterminate'].includes(category) ? 'pending' : 'unknown' });
  }
  const statusDays = activityMap(jiraRecords, window.dates, { timeZone, coverageComplete: complete });
  const statusLabels = { ready: 'completed', pending: 'open', unknown: 'unknown', empty: 'empty' };
  return {
    complete,
    days: activityMap(records, window.dates, { timeZone, coverageComplete: complete })
      .map((day, index) => ({ ...day, jiraState: statusLabels[statusDays[index].status], issues: [...(byDate.get(day.date)?.values() ?? [])] }))
  };
}
