export function parseChangelog(page) {
  if (!Array.isArray(page?.values)) throw new Error('Jira returned an invalid changelog.');
  return { total: Number.isInteger(page.total) ? page.total : null, startAt: Number.isInteger(page.startAt) ? page.startAt : null,
    events: page.values.map((event) => ({ id: String(event.id ?? ''), author: event.author?.displayName ?? 'Unknown', created: event.created ?? null,
      changes: Array.isArray(event.items) ? event.items.map((item) => ({ field: item.field ?? 'Unknown field', before: item.fromString ?? null, after: item.toString ?? null })) : [] })) };
}
