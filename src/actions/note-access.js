export function canOpenNote(note, accountId, { revoked, now }) {
  return Boolean(note && accountId && note.recipient === accountId && !revoked &&
    Number.isFinite(now) && Date.parse(note.expires) > now);
}

export async function consumeOnce(reserve) {
  try { await reserve(); return true; }
  catch { return false; }
}
