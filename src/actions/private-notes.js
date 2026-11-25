import {reserveNote} from '../backend/project-capacity.js';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { canOpenNote, consumeOnce } from './note-access.js';

const unavailable = () => new Error('Note unavailable. Check the issue, note code, access and expiry.');
async function noteContext(context) {
  const id = String(context?.extension?.issue?.id ?? '');
  if (!/^\d{1,20}$/.test(id) || !context.accountId) throw unavailable();
  const issue = await api.asUser().requestJira(route`/rest/api/3/issue/${id}?fields=summary`);
  if (!issue.ok) throw unavailable();
  return { id, user: context.accountId };
}
function noteKey(id, code) {
  if (typeof code !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(code)) throw unavailable();
  return `cl-note:${id}:${code}`;
}
async function audit(key, action, user) {
  const at = new Date().toISOString();
  await kvs.set(`${key}:audit:${at}:${randomUUID()}`, { action, user, at }, { ttl: { unit: 'DAYS', value: 35 } });
}

export async function createPrivateNote({ context, payload }) {
  const { id, user } = await noteContext(context);
  const { recipient, envelope, hours } = payload ?? {};
  if (typeof recipient !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(recipient) ||
      !/^[a-f\d]{24}$/.test(envelope?.iv ?? '') || !/^[a-f\d]{64}$/.test(envelope?.verifier ?? '') ||
      typeof envelope?.data !== 'string' || envelope.data.length > 32032 || !/^(?:[a-f\d]{2}){17,}$/.test(envelope.data) ||
      ![1, 24, 168].includes(hours)) {
    throw new Error('Enter a recipient, a valid encrypted note, and an expiry.');
  }
  const code = randomUUID();
  await reserveNote(context.extension.project.id, code);
  const key = noteKey(id, code);
  const expires = new Date(Date.now() + hours * 3600000).toISOString();
  await kvs.set(key, { author: user, recipient, expires, version: 2 }, { ttl: { unit: 'DAYS', value: 35 }, keyPolicy: 'FAIL_IF_EXISTS' });
  await kvs.setSecret(`${key}:secret`, { iv: envelope.iv, data: envelope.data, verifier: envelope.verifier },
    { ttl: { unit: 'HOURS', value: hours }, keyPolicy: 'FAIL_IF_EXISTS' });
  await audit(key, 'created', user);
  return { code, expires };
}
export async function openPrivateNote({ context, payload }) {
  const { id, user } = await noteContext(context);
  const key = noteKey(id, payload?.code);
  const note = await kvs.get(key);
  if (!canOpenNote(note, user, { revoked: await kvs.get(`${key}:revoked`), now: Date.now() })) throw unavailable();
  const secret = await kvs.getSecret(`${key}:secret`);
  if (!secret || !(Date.parse(note.expires) > Date.now())) throw unavailable();
  if (note.version === 2) {
    const verifier = payload?.verifier;
    if (typeof verifier !== 'string' || !/^[a-f\d]{64}$/.test(verifier) ||
        !/^[a-f\d]{64}$/.test(secret.verifier ?? '') ||
        !timingSafeEqual(Buffer.from(verifier, 'hex'), Buffer.from(secret.verifier, 'hex'))) throw unavailable();
    if (!(await consumeOnce(() => kvs.set(`${key}:consumed`, true, {
      keyPolicy: 'FAIL_IF_EXISTS', ttl: { unit: 'DAYS', value: 8 }
    })))) throw unavailable();
  }
  await audit(key, 'viewed', user);
  if (!canOpenNote(note, user, { revoked: await kvs.get(`${key}:revoked`), now: Date.now() })) throw unavailable();
  if (note.version === 2) {
    await kvs.deleteSecret(`${key}:secret`);
    return { envelope: { iv: secret.iv, data: secret.data }, expires: note.expires };
  }
  return { text: secret.text, expires: note.expires };
}
export async function revokePrivateNote({ context, payload }) {
  const { id, user } = await noteContext(context);
  const key = noteKey(id, payload?.code);
  if ((await kvs.get(key))?.author !== user) throw unavailable();
  await kvs.set(`${key}:revoked`, true, { ttl: { unit: 'DAYS', value: 35 } });
  await audit(key, 'revoked', user);
  await kvs.deleteSecret(`${key}:secret`);
  return { revoked: true };
}
export async function getPrivateNoteHistory({ context, payload }) {
  const { id, user } = await noteContext(context);
  const key = noteKey(id, payload?.code);
  if ((await kvs.get(key))?.author !== user) throw unavailable();
  const result = await kvs.query().where('key', WhereConditions.beginsWith(`${key}:audit:`)).limit(20).getMany();
  return { history: result.results.map(({ value }) => ({ action: value.action, at: value.at })), more: Boolean(result.nextCursor) };
}
