import { createHmac } from 'node:crypto';

/**
 * Call from a trusted mail gateway after authenticating the exact mailbox.
 * verifiedMailbox must come from the gateway, never from the message headers.
 */
export function createMailboxHeaders({ forwardedBody, verifiedMailbox, secret, now = Date.now() }) {
  if (typeof forwardedBody !== 'string' || Buffer.byteLength(forwardedBody) > 512 * 1024 ||
      typeof verifiedMailbox !== 'string' || typeof secret !== 'string' || secret.length < 32 ||
      !/^\d{13}$/.test(String(now))) throw new Error('Verified sender, forwarded body and a gateway secret are required.');
  const payload = JSON.parse(forwardedBody);
  const sender = verifiedMailbox.trim().toLowerCase();
  const reported = payload?.FromFull?.Email;
  const messageId = payload?.MessageID;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender) || typeof reported !== 'string' ||
      sender !== reported.trim().toLowerCase() || typeof messageId !== 'string' ||
      !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(messageId)) {
    throw new Error('The forwarded payload must match the authenticated mailbox.');
  }
  const at = String(now);
  const input = JSON.stringify(['changelens-mailbox-v1', at, sender, messageId.toLowerCase(), forwardedBody]);
  return {
    'X-ChangeLens-Verified-At': at,
    'X-ChangeLens-Mailbox-Proof': createHmac('sha256', secret).update(input).digest('hex')
  };
}
