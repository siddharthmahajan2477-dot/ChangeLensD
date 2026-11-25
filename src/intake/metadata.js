export function readCreateFieldPage(page) {
  const fields = page?.fields ?? page?.values;
  if (!Array.isArray(fields)) throw new Error('Jira returned unrecognized create field metadata.');
  return fields;
}
