import { createHmac, timingSafeEqual } from 'node:crypto';

function header(headers, name) {
  const values = Object.entries(headers ?? {}).filter(([key]) => key.toLowerCase() === name).flatMap(([, values]) => values);
  return values.length === 1 && typeof values[0] === 'string' ? values[0] : '';
}
export function verifyMailboxProof(request, { secret, sender, messageId, now = Date.now() }) {
  if (typeof secret !== 'string' || secret.length < 32) return false;
  const at = header(request.headers, 'x-changelens-verified-at');
  const proof = header(request.headers, 'x-changelens-mailbox-proof');
  if (!/^\d{13}$/.test(at) || Math.abs(now - Number(at)) > 5 * 60000 || !/^[a-f\d]{64}$/.test(proof)) return false;
  const input = JSON.stringify(['changelens-mailbox-v1', at, sender, messageId, request.body]);
  return timingSafeEqual(createHmac('sha256', secret).update(input).digest(), Buffer.from(proof, 'hex'));
}
