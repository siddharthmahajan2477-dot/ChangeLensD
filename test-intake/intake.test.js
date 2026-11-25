import test from 'node:test';
import assert from 'node:assert/strict';
import { createIntakeService } from '../src/intake/intake.js';

function setup({ authorizeForm = async () => true, matches = [], createParent } = {}) {
  const calls = [];
  const state = { exactIds: new Map() };
  const jira = {
    findPossibleMatches: async () => matches,
    createParent: createParent ?? (async (event, options) => {
      calls.push({ event, options });
      return { key: 'CHG-1' };
    }),
  };
  return { service: createIntakeService({ allowedProjects: ['CHG'], authorizeForm, jira, state }), calls, state };
}

test('an already-created Jira issue is adopted, not created again; retries are duplicates', async () => {
  const { service, calls } = setup();
  const event = { kind: 'jira-created', projectKey: 'CHG', id: '10001', issueKey: 'CHG-1' };
  assert.deepEqual(await service.process(event), { status: 'adopted', issueKey: 'CHG-1' });
  assert.deepEqual(await service.process(event), { status: 'duplicate', issueKey: 'CHG-1' });
  assert.equal(calls.length, 0);
});

test('an authorized form creates one parent and repeat submission does not', async () => {
  const { service, calls } = setup();
  const event = { kind: 'form', projectKey: 'CHG', id: 'submission-1', actor: 'user-1', summary: 'API change' };
  assert.deepEqual(await service.process(event), { status: 'created', issueKey: 'CHG-1' });
  assert.deepEqual(await service.process(event), { status: 'duplicate', issueKey: 'CHG-1' });
  assert.equal(calls.length, 1);
  assert.equal(typeof calls[0].options.idempotencyKey, 'string');
});

test('a cross-channel candidate is flagged for review, never merged or created', async () => {
  const { service, calls } = setup({ matches: ['CHG-7'] });
  const result = await service.process({ kind: 'form', projectKey: 'CHG', id: 'form-2', actor: 'user-1' });
  assert.deepEqual(result, { status: 'review', reason: 'possible-existing-change', matches: ['CHG-7'] });
  assert.equal(calls.length, 0);
});

test('disallowed project, self-generated event, missing IDs, and unauthorized form do not create', async () => {
  const { service, calls } = setup({ authorizeForm: async () => false });
  assert.equal((await service.process({ kind: 'jira-created', projectKey: 'OTHER', id: 'a', issueKey: 'OTHER-1' })).reason, 'project-not-allowed');
  assert.equal((await service.process({ kind: 'jira-created', projectKey: 'CHG', selfGenerated: true, id: 'a', issueKey: 'CHG-1' })).reason, 'self-generated');
  assert.equal((await service.process({ kind: 'form', projectKey: 'CHG', id: '' })).reason, 'missing-exact-id');
  assert.equal((await service.process({ kind: 'form', projectKey: 'CHG', id: 'a', actor: 'unknown' })).reason, 'unauthorized');
  assert.equal(calls.length, 0);
});

test('concurrent submissions in one process call the adapter only once', async () => {
  let count = 0;
  const { service } = setup({ createParent: async () => {
    count += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { key: 'CHG-3' };
  } });
  const event = { kind: 'form', projectKey: 'CHG', id: 'same', actor: 'user-1' };
  const results = await Promise.all([service.process(event), service.process(event)]);
  assert.equal(count, 1);
  assert.deepEqual(results.map((r) => r.issueKey), ['CHG-3', 'CHG-3']);
});

test('a failed creation is not cached as successful', async () => {
  let count = 0;
  const { service } = setup({ createParent: async () => {
    if (++count === 1) throw new Error('temporary failure');
    return { key: 'CHG-4' };
  } });
  const event = { kind: 'form', projectKey: 'CHG', id: 'retry', actor: 'user-1' };
  await assert.rejects(service.process(event), /temporary failure/);
  assert.deepEqual(await service.process(event), { status: 'created', issueKey: 'CHG-4' });
});

test('an unavailable candidate lookup fails closed instead of creating a possible duplicate', async () => {
  let creates = 0;
  const service = createIntakeService({
    allowedProjects: ['CHG'],
    authorizeForm: async () => true,
    jira: {
      findPossibleMatches: async () => { throw new Error('lookup unavailable'); },
      createParent: async () => { creates += 1; return { key: 'CHG-8' }; },
    },
  });
  await assert.rejects(service.process({ kind: 'form', projectKey: 'CHG', id: 'new', actor: 'user-1' }), /lookup unavailable/);
  assert.equal(creates, 0);
});
