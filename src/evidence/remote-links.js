export function parseRemoteLinks(data) {
  if (!Array.isArray(data)) throw new Error('Jira returned invalid remote links.');
  return data.map((link) => {
    const url = typeof link?.object?.url === 'string' ? link.object.url : '';
    let safe = false;
    try { safe = ['http:', 'https:'].includes(new URL(url).protocol); } catch { safe = false; }
    return { title: typeof link?.object?.title === 'string' ? link.object.title : 'Untitled link', url: safe ? url : null, relationship: link.relationship ?? null };
  });
}
