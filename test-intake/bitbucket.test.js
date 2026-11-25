import test from 'node:test';
import assert from 'node:assert/strict';
import { bitbucketTarget, readBitbucket } from '../src/bitbucket/read.js';

const repo = { workspace: 'dev-team', repository: 'checkout' };
const pr = bitbucketTarget({ ...repo, kind: 'pull-request', number: '5' });
const deps = bitbucketTarget({ ...repo, kind: 'dependencies', commit: 'a'.repeat(40) });
const reply = data => ({ ok: true, text: async () => JSON.stringify(data) });

test('builds fixed Bitbucket paths and rejects traversal and ambiguous revisions', () => {
  assert.equal(pr.path, '/2.0/repositories/dev-team/checkout/pullrequests/5');
  assert.match(deps.path, /\/package\.json$/);
  assert.throws(() => bitbucketTarget({ ...repo, kind: 'pull-request', number: '5?x=1' }));
  assert.throws(() => bitbucketTarget({ ...repo, repository: '../private', kind: 'pull-request', number: '5' }));
  assert.throws(() => bitbucketTarget({ ...repo, kind: 'dependencies', commit: 'main' }));
});

test('counts returned review states, with missing participants shown as unknown', async () => {
  const data = { id: 5, title: 'Checkout change', state: 'OPEN' };
  const { approvals, changesRequested } = await readBitbucket(pr, async () => reply({
    ...data, participants: [{ approved: true }, { state: 'changes_requested' }]
  }));
  assert.equal(approvals, 1);
  assert.equal(changesRequested, 1);
  assert.equal((await readBitbucket(pr, async () => reply(data))).approvals, null);
  assert.equal((await readBitbucket(pr, async () => reply({ ...data, id: 6 }))).status, 'unavailable');
});

test('keeps dependency groups, omits credential-bearing specifiers and distinguishes denied access', async () => {
  const result = await readBitbucket(deps, async () => reply({
    dependencies: { example: '^1.0.0' }, devDependencies: { fixture: 'https://user:secret@example.com/project' }
  }));
  assert.deepEqual(result.dependencies, [
    { name: 'example', group: 'dependencies', version: '^1.0.0' },
    { name: 'fixture', group: 'devDependencies', version: null }
  ]);
  assert.equal((await readBitbucket(deps, async () => ({ ok: false, status: 403 }))).status, 'unavailable');
});
