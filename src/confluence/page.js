/** Reads one explicit Confluence page through a caller-provided current-user adapter. */
export async function readPage({ pageId } = {}, { requestPage } = {}) {
  if (typeof requestPage !== 'function') throw new TypeError('A current-user Confluence adapter is required.');
  if (typeof pageId !== 'string' || !/^\d{1,20}$/.test(pageId)) return { status: 'invalid', message: 'Enter a numeric Confluence page ID.' };
  // Do not catch adapter exceptions: Forge may need an uncaught authorization error to prompt for consent.
  const response = await requestPage(pageId);
  if ([401,403,404].includes(response.status)) return { status: 'unavailable', message: 'Page unavailable. Check the page ID, app connection and your Confluence permissions.' };
  if (response.status === 429 || response.status >= 500) return { status: 'unavailable', message: 'Confluence is temporarily unavailable or rate-limited; try again later.' };
  if (!response.ok) return { status: 'unavailable', message: `Confluence could not return the page (HTTP ${response.status}).` };
  let page;
  try { page = await response.json(); }
  catch { return { status: 'unavailable', message: 'Confluence returned an unreadable response.' }; }
  if (String(page?.id ?? '') !== pageId || typeof page?.title !== 'string') return { status: 'unavailable', message: 'Confluence returned an unexpected page response.' };
  const storage = page?.body?.storage?.value;
  const hasBody = typeof storage === 'string';
  const limit = 40000;
  return { status: 'available', page: { id: pageId, title: page.title, ...(typeof page.status === 'string' ? { status: page.status } : {}), version: Number.isInteger(page?.version?.number) ? page.version.number : null, contentFormat: hasBody ? 'confluence-storage' : null, content: hasBody ? storage.slice(0, limit) : null, truncated: hasBody ? storage.length > limit : false } };
}
