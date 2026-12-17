export function parseRemoteLinks(data) {
  if (!Array.isArray(data)) throw new Error('Jira returned invalid remote links.');
  return data.map((link) => {
    const url = typeof link?.object?.url === 'string' ? link.object.url : '';
    let destination = null;
    try {
      const parsed = new URL(url);
      if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) destination = url;
    } catch { /* An unreadable link remains visible without a destination. */ }
    return { title: typeof link?.object?.title === 'string' ? link.object.title : 'Untitled link',
      url: destination, relationship: typeof link?.relationship === 'string' ? link.relationship : null };
  });
}
