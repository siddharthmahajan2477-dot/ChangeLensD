export function appendMarkup(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 4000 ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) {
    throw new Error('Enter an update between 1 and 4,000 characters.');
  }
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
  return '<p>' + text.trim().replace(/[&<>]/g, ch => entities[ch]).replace(/\r\n|\r|\n/g, '<br />') + '</p>';
}

export async function appendPageUpdate(payload, { read, update }) {
  const { pageId, version, text, confirmed } = payload ?? {};
  if (confirmed !== true || !Number.isSafeInteger(version) || version < 1 || version >= Number.MAX_SAFE_INTEGER) {
    return { status: 'invalid', message: 'Review the update and confirm publication.' };
  }
  let addition;
  try { addition = appendMarkup(text); }
  catch (error) { return { status: 'invalid', message: error.message }; }
  const result = await read({ pageId });
  if (result.status !== 'available') return result;
  const page = result.page;
  if (page.version !== version) {
    return { status: 'conflict', message: 'This page changed. Reload it and review the update again.' };
  }
  if (page.status !== 'current' || page.truncated || typeof page.content !== 'string') {
    return { status: 'invalid', message: 'Only published pages with a complete body can be updated here.' };
  }
  let response;
  try {
    response = await update(page.id, {
      id: page.id,
      status: 'current',
      title: page.title,
      body: { representation: 'storage', value: page.content + addition },
      version: { number: version + 1, message: 'ChangeLens page update' }
    });
  } catch (error) {
    if (error?.name === 'NEEDS_AUTHENTICATION_ERR' || error?.name === 'RequireUserConsentError') throw error;
    return { status: 'unknown', message: 'Could not confirm publication. Open Confluence and check the page before retrying.' };
  }
  if (response.status === 409) return { status: 'conflict', message: 'This page changed during publication. Reload and review it again.' };
  if (response.status >= 500) return { status: 'unknown', message: 'Could not confirm publication. Check the page in Confluence before retrying.' };
  if (!response.ok) return { status: 'rejected', message: `Confluence rejected the update (HTTP ${response.status}). Check edit permissions and reload the page.` };
  const saved = await response.json().catch(() => null);
  if (String(saved?.id) !== page.id || saved?.version?.number !== version + 1) {
    return { status: 'unknown', message: 'Check the page in Confluence to confirm the update.' };
  }
  return { status: 'published', version: saved.version.number };
}
