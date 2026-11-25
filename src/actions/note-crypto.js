const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
function bytes(value, length) {
  if (typeof value !== 'string' || value.length !== length * 2 || !/^[a-f\d]+$/i.test(value)) throw new Error('Enter the private note key exactly as shared.');
  return Uint8Array.from(value.match(/../g), byte => parseInt(byte, 16));
}
export async function noteVerifier(key) {
  return hex(await crypto.subtle.digest('SHA-256', bytes(key, 32)));
}
export async function encryptNote(text) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  const shareKey = hex(raw);
  return { shareKey, envelope: { iv: hex(iv), data: hex(encrypted), verifier: await noteVerifier(shareKey) } };
}
export async function decryptNote(envelope, shareKey) {
  const key = await crypto.subtle.importKey('raw', bytes(shareKey, 32), 'AES-GCM', false, ['decrypt']);
  const data = bytes(envelope.data, envelope.data.length / 2);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(envelope.iv, 12) }, key, data);
  return new TextDecoder().decode(clear);
}
