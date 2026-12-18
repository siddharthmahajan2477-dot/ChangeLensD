import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { receivePostmark } from '../src/mail-intake/postmark.js';

const config = { secret: 'a'.repeat(32), projectId: '123', issueTypeId: '10000', allowedSenders: 'owner@example.com' };
const mail = {
  MessageID: '883953f4-6105-42a2-a16a-77a8eac79483',
  FromFull: { Email: 'OWNER@example.com' },
  Subject: 'Release review',
  TextBody: 'Please review the API change.',
  Attachments: [{ Name: 'checks.txt', Content: 'dGVzdA==' }]
};
const request = {
  method: 'POST',
  headers: { Authorization: ['Basic ' + Buffer.from('changelens:' + config.secret).toString('base64')] },
  body: JSON.stringify(mail)
};
function fixture(overrides = {}) {
  const records = new Map();
  const writes = [];
  const adapters = {
    reserve: async (key, value) => {
      if (records.has(key)) throw new Error('already reserved');
      records.set(key, value);
    },
    read: async key => records.get(key),
    save: async (key, value) => records.set(key, value),
    create: async issue => {
      writes.push(issue);
      return { status: 201, json: async () => ({ key: 'CLTEST-7' }) };
    },
    findCreated: async () => null,
    report: () => {},
    ...overrides
  };
  return { adapters, writes };
}

test('creates one issue for a provider delivery and its replays', async () => {
  const { adapters, writes } = fixture();
  assert.equal(await receivePostmark(request, config, adapters), 'accepted');
  assert.equal(await receivePostmark(request, config, adapters), 'accepted');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].fields.project, { id: '123' });
  const description = JSON.stringify(writes[0].fields.description);
  assert.match(description, /checks.txt/);
  assert.doesNotMatch(description, /dGVzdA==/);
});

test('rejects bad credentials, other senders and an oversized request before Jira writes', async () => {
  const { adapters, writes } = fixture();
  assert.equal(await receivePostmark({ ...request, headers: {} }, config, adapters), 'unauthorized');
  const forged = { ...mail, FromFull: { Email: 'other@example.com' } };
  assert.equal(await receivePostmark({ ...request, body: JSON.stringify(forged) }, config, adapters), 'invalid');
  assert.equal(await receivePostmark({ ...request, body: 'x'.repeat(600000) }, config, adapters), 'invalid');
  assert.equal(writes.length, 0);
});

test('a replay can reconcile a previously unconfirmed write without creating again', async () => {
  let calls = 0;
  let issueKey = null;
  const { adapters } = fixture({
    create: async () => { calls++; throw new Error('response lost'); },
    findCreated: async () => issueKey
  });
  assert.equal(await receivePostmark(request, config, adapters), 'unavailable');
  assert.equal(await receivePostmark(request, config, adapters), 'unavailable');
  issueKey = 'CLTEST-7';
  assert.equal(await receivePostmark(request, config, adapters), 'accepted');
  assert.equal(calls, 1);
});

test('requires a configured sender code, strips it from the issue and uploads files once', async () => {
  const code = 'b'.repeat(32);
  const protectedConfig = { ...config, senderCodeHashes: JSON.stringify({
    'owner@example.com': createHash('sha256').update(code).digest('hex')
  }) };
  let uploads = 0;
  const { adapters, writes } = fixture({ upload: async (_key, files) => { uploads++; return files.count === 1; } });
  assert.equal(await receivePostmark(request, protectedConfig, adapters), 'invalid');
  const verified = { ...request, body: JSON.stringify({ ...mail, TextBody: `ChangeLens-Code: ${code}\n${mail.TextBody}` }) };
  assert.equal(await receivePostmark(verified, protectedConfig, adapters), 'accepted');
  assert.equal(await receivePostmark(verified, protectedConfig, adapters), 'accepted');
  assert.equal(uploads, 1);
  assert.equal(JSON.stringify(writes).includes(code), false);
});

test('an email with an existing shared change ID is held without creating a Jira issue', async () => {
  let lookups = 0;
  const { adapters, writes } = fixture({ findExistingChange: async (project, reference) => {
    lookups++;
    assert.equal(project, '123');
    assert.equal(reference, 'checkout-api-v2');
    return true;
  } });
  const incoming = { ...request, body: JSON.stringify({ ...mail, TextBody: 'ChangeLens-Change-ID: Checkout-API-v2\nStill the same change' }) };
  assert.equal(await receivePostmark(incoming, config, adapters), 'accepted');
  assert.equal(await receivePostmark(incoming, config, adapters), 'accepted');
  assert.equal(lookups, 1);
  assert.equal(writes.length, 0);
});

test('thread reply processing never falls through to issue creation',async()=>{
 const {adapters,writes}=fixture({receiveReply:async()=> 'unauthorized'});
 const incoming={...request,body:JSON.stringify({...mail,MailboxHash:'cl-'+'e'.repeat(48)})};
 assert.equal(await receivePostmark(incoming,config,adapters),'unauthorized');
 assert.equal(writes.length,0);
});
test('automatic mail does not create a ticket or generate another acknowledgement',async()=>{
 const {adapters,writes}=fixture({startCorrespondence:()=>assert.fail('unexpected acknowledgement')});
 const incoming={...request,body:JSON.stringify({...mail,Headers:[{Name:'Auto-Submitted',Value:'auto-replied'}]})};
 assert.equal(await receivePostmark(incoming,config,adapters),'accepted');
 assert.equal(writes.length,0);
});

test('intake uses the configured envelope recipient before creating a Jira issue', async () => {
  const { adapters, writes } = fixture();
  const receiver = 'intake@example.com';
  const withReceiver = { ...config, receiver };
  const wrongRoute = { ...mail, ToFull: [{ Email: receiver }], OriginalRecipient: 'other@example.com' };
  assert.equal(await receivePostmark(request, withReceiver, adapters), 'invalid');
  assert.equal(await receivePostmark({ ...request, body: JSON.stringify(wrongRoute) }, withReceiver, adapters), 'invalid');
  assert.equal(writes.length, 0);
  const deliver = { ...request, body: JSON.stringify({ ...mail, OriginalRecipient: 'INTAKE@example.com' }) };
  assert.equal(await receivePostmark(deliver, withReceiver, adapters), 'accepted');
  assert.equal(await receivePostmark(deliver, withReceiver, adapters), 'accepted');
  assert.equal(writes.length, 1);
});

test('paused email automation leaves deliveries retryable without reserving or creating tickets', async () => {
  let enabled = false;
  const { adapters, writes } = fixture({ mayProcessMail: async () => enabled });
  assert.equal(await receivePostmark(request, config, adapters), 'unavailable');
  assert.equal(writes.length, 0);
  enabled = true;
  assert.equal(await receivePostmark(request, config, adapters), 'accepted');
  assert.equal(await receivePostmark(request, config, adapters), 'accepted');
  assert.equal(writes.length, 1);
});
