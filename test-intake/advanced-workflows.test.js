import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { scanLockfile } from '../src/bitbucket/lockfile.js';
import { encryptNote, decryptNote, noteVerifier } from '../src/actions/note-crypto.js';
import { consumeOnce } from '../src/actions/note-access.js';
import { verifyMailboxProof } from '../src/mail-intake/gateway-proof.js';
import { crossChannelCandidates } from '../src/intake/duplicates.js';
import { createMailboxHeaders } from '../scripts/mailbox-gateway-proof.mjs';
import { processSubscription } from '../src/reminders/core.mjs';

test('npm lockfile scan resolves nested and hoisted transitives and flags unresolved edges', () => {
  const result = scanLockfile({ lockfileVersion: 3, packages: {
    '': { dependencies: { api: '1' } },
    'node_modules/api': { version: '1.0.0', dependencies: { parser: '2', broken: '*', shared: '1' } },
    'node_modules/api/node_modules/parser': { version: '2.0.0', dependencies: { shared: '1' } },
    'node_modules/shared': { version: '1.0.0' },
    'node_modules/unreachable': { version: '8.0.0' }
  } });
  assert.deepEqual(result.dependencies.map(({ name, depth }) => [name, depth]), [['api', 1], ['parser', 2], ['shared', 2]]);
  assert.equal(result.missingEdges, 1);
  assert.equal(result.partial, true);
});

test('browser encryption round-trips and rejects a wrong key or tampering', async () => {
  const { envelope, shareKey } = await encryptNote('Confidential test note 🔑');
  const another = await encryptNote('Different note');
  assert.equal(await noteVerifier(shareKey), envelope.verifier);
  assert.equal(await decryptNote(envelope, shareKey), 'Confidential test note 🔑');
  await assert.rejects(decryptNote(envelope, another.shareKey));
  const changed = (envelope.data.startsWith('00') ? '11' : '00') + envelope.data.slice(2);
  await assert.rejects(decryptNote({ ...envelope, data: changed }, shareKey));
});

test('simultaneous note retrievals produce only one successful conditional reservation', async () => {
  let consumed = false;
  const reserve = async () => {
    if (consumed) throw new Error('exists');
    consumed = true;
  };
  assert.deepEqual(await Promise.all([consumeOnce(reserve), consumeOnce(reserve)]), [true, false]);
});

test('mailbox proof binds the authenticated sender, raw body and recent timestamp', () => {
  const sender = 'owner@example.com';
  const messageId = '883953f4-6105-42a2-a16a-77a8eac79483';
  const now = 1795411200000;
  const secret = 's'.repeat(32);
  const body = '{"hello":"world"}';
  const signature = createHmac('sha256', secret).update(JSON.stringify(['changelens-mailbox-v1', String(now), sender, messageId, body])).digest('hex');
  const request = { body, headers: {
    'X-ChangeLens-Verified-At': [String(now)], 'X-ChangeLens-Mailbox-Proof': [signature]
  } };
  const settings = { sender, messageId, now, secret };
  assert.equal(verifyMailboxProof(request, settings), true);
  assert.equal(verifyMailboxProof({ ...request, body: body + ' ' }, settings), false);
  assert.equal(verifyMailboxProof(request, { ...settings, sender: 'other@example.com' }), false);
  assert.equal(verifyMailboxProof(request, { ...settings, now: now + 300001 }), false);
});

test('shared change IDs match across channels even when the summaries differ', () => {
  const { matches } = crossChannelCandidates('Release requested by email', { issues: [
    { key: 'CL-1', fields: { summary: 'Original Jira request', labels: ['cl-change-checkout-api-v2'] } },
    { key: 'CL-2', fields: { summary: 'Different request', labels: ['cl-change-checkout-api-v3'] } }
  ] }, undefined, 'checkout-api-v2');
  assert.deepEqual(matches.map(issue => issue.key), ['CL-1']);
});

test('gateway signs only matching mailbox identity and produces the expected intake headers', () => {
  const sender = 'owner@example.com';
  const messageId = '883953f4-6105-42a2-a16a-77a8eac79483';
  const now = 1795411200000;
  const secret = 's'.repeat(32);
  const body = JSON.stringify({ FromFull: { Email: sender }, MessageID: messageId });
  const options = { forwardedBody: body, verifiedMailbox: sender, secret, now };
  assert.throws(() => createMailboxHeaders({ ...options, verifiedMailbox: 'someone@example.com' }));
  assert.equal(verifyMailboxProof({ body, headers: createMailboxHeaders(options) }, { sender, messageId, secret, now }), true);
});

test('scheduled escalation requires an active opt-in and three overdue days', async () => {
  const now = new Date('2026-11-23T13:00:00Z');
  const subscription = { enabled: true, accountId: 'assignee', projectId: '42', escalationRecipient: 'approver', timeZone: 'UTC', windowDays: 2 };
  const item = { id: '123', key: 'CL-1', projectId: '42', assigneeId: 'assignee', statusCategory: 'new', dueDate: '2026-11-20' };
  let escalations = 0;
  const run = (issue, active) => processSubscription(subscription, {
    listIssues: async () => ({ issues: [issue], partial: false }), getIssue: async () => issue,
    getSubscription: async () => active, reserve: async () => {}, notify: async () => 204, record: async () => {},
    escalate: async () => { escalations++; }
  }, now);
  await run({ ...item, dueDate: '2026-11-21' }, subscription);
  await run(item, { ...subscription, escalationRecipient: '' });
  await run(item, subscription);
  assert.equal(escalations, 1);
});
