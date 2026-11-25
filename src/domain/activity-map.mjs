/**
 * Aggregate already-authorized change records for the calendar. This module
 * does not fetch Jira data or enforce tenant/project permissions; callers must
 * provide filtered data and truthfully indicate whether source coverage is complete.
 */
export function activityMap(records, dates, { timeZone, coverageComplete } = {}) {
  if (!Array.isArray(records) || !Array.isArray(dates)) throw new TypeError('records and dates must be arrays');
  if (typeof timeZone !== 'string' || !timeZone) throw new TypeError('timeZone is required');
  if (typeof coverageComplete !== 'boolean') throw new TypeError('coverageComplete must be boolean');
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const allowed = new Set(['ready', 'blocked', 'pending', 'unknown']);
  const priority = { ready: 0, pending: 1, unknown: 2, blocked: 3 };
  const days = new Map();
  for (const date of dates) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date || days.has(date)) throw new TypeError('dates must be unique valid YYYY-MM-DD values');
    days.set(date, { date, changes: new Map() });
  }
  for (const record of records) {
    if (typeof record.id !== 'string' || !record.id.trim() || typeof record.at !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/.test(record.at) || !Number.isFinite(Date.parse(record.at)) || !allowed.has(record.status)) throw new TypeError('record requires id, zoned timestamp and known status');
    const parts = Object.fromEntries(formatter.formatToParts(new Date(record.at)).map(({ type, value }) => [type, value]));
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    const day = days.get(date);
    if (!day) continue;
    const existing = day.changes.get(record.id);
    if (!existing || priority[record.status] > priority[existing]) day.changes.set(record.id, record.status);
  }
  return [...days.values()].map(({ date, changes }) => {
    const statuses = [...changes.values()];
    const mostUrgent = statuses.reduce((best, state) => priority[state] > priority[best] ? state : best, 'ready');
    return { date, count: coverageComplete ? changes.size : null, observedCount: changes.size, status: coverageComplete ? (changes.size ? mostUrgent : 'empty') : 'unknown', coverage: coverageComplete ? 'complete' : 'partial' };
  });
}
