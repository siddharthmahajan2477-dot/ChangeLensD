export function parseAttachments(issue) {
  const attachments = issue?.fields?.attachment;
  if (!Array.isArray(attachments)) return { available: false, items: [] };
  return { available: true, items: attachments.map((item) => ({ name: item.filename ?? 'Unnamed attachment', size: Number.isFinite(item.size) ? item.size : null, created: item.created ?? null, author: item.author?.displayName ?? 'Unknown' })) };
}
