export function groupedChanges(history, actor, cursor) {
  const fields = new Map();
  for (const entry of history) {
    if (entry.author?.accountId !== actor || !/^\d+$/.test(entry.id) ||
        BigInt(entry.id) <= BigInt(cursor)) continue;
    for (const item of entry.items || []) {
      const key = item.fieldId || item.field;
      const previous = fields.get(key);
      fields.set(key,{
        field:item.field,
        from:previous ? previous.from : item.fromString,
        to:item.toString,
        first:previous ? previous.first : item.from,
        last:item.to
      });
    }
  }
  return [...fields.values()].filter(row=>row.from!==row.to || row.first!==row.last)
    .map(({field,from,to})=>({field,from:from ?? '(empty)',to:to ?? '(empty)'}));
}
