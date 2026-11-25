import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { matchSignedPullRequest } from '../src/bitbucket/webhook.js';
import { pageRevision, appendDiff, proposalAccess } from '../src/confluence/proposal-policy.js';
import { crossChannelCandidates } from '../src/intake/duplicates.js';

const config = { secret: 's'.repeat(32), repository: 'workspace/demo', repositoryUuid: '{12345678-1234-1234-1234-123456789abc}', projectKey: 'CLTEST' };
test('same change summaries match across channels without matching the current issue', () => {
  const issue = (key, summary, labels = []) => ({ key, fields: { summary, labels } });
  const result = crossChannelCandidates('Release  change', { nextPageToken: 'next', issues: [
    issue('CLTEST-1', 'Release change', ['changelens-source-form']),
    issue('CLTEST-2', 'Release change', ['cl-email-' + 'a'.repeat(64)]),
    issue('CLTEST-3', 'release CHANGE'), issue('CLTEST-4', 'Release change'),
    issue('CLTEST-5', 'Other change')
  ] }, 'CLTEST-4');
  assert.deepEqual(result.matches.map(({ key, channel }) => [key, channel]), [
    ['CLTEST-1', 'ChangeLens form'], ['CLTEST-2', 'Email intake'], ['CLTEST-3', 'Jira or other source']
  ]);
  assert.equal(result.partial, true);
});
function event(repository = config.repository) {
  const body = JSON.stringify({
    repository: { full_name: repository, uuid: config.repositoryUuid },
    pullrequest: { id: 42, title: 'CLTEST-6 CLTEST-6 OTHER-2 Fix a bug', source: { branch: { name: 'feature/CLTEST-7-build' } } }
  });
  return { method: 'POST', body, headers: {
    'X-Hub-Signature': ['sha256=' + createHmac('sha256', config.secret).update(body).digest('hex')],
    'X-Event-Key': ['pullrequest:created']
  } };
}

test('a signed Bitbucket event extracts distinct keys only in the configured project', () => {
  const result = matchSignedPullRequest(event(), config);
  assert.deepEqual(result, { status: 'accepted', keys: ['CLTEST-6', 'CLTEST-7'], id: 42,
    url: 'https://bitbucket.org/workspace/demo/pull-requests/42' });
});

test('an altered webhook body and a signed event from another repo are rejected', () => {
  const request = event();
  assert.equal(matchSignedPullRequest({ ...request, body: request.body + ' ' }, config).status, 'invalid');
  assert.equal(matchSignedPullRequest(event('workspace/other'), config).status, 'invalid');
});

test('a saved Confluence proposal cannot use the author or a removed reviewer as its approver', () => {
  const proposal = { author: 'author', reviewer: 'reviewer' };
  assert.deepEqual(proposalAccess(proposal, 'author', ['author', 'reviewer']), { author: true, reviewer: false });
  assert.deepEqual(proposalAccess(proposal, 'reviewer', ['reviewer']), { author: false, reviewer: true });
  assert.deepEqual(proposalAccess(proposal, 'reviewer', []), { author: false, reviewer: false });
});

test('proposal revision includes the page body and version and the diff only appends text', () => {
  const page = { id: '42', title: 'Plan', status: 'current', content: '<p>Plan</p>', version: 1 };
  assert.notEqual(pageRevision(page), pageRevision({ ...page, version: 2 }));
  assert.notEqual(pageRevision(page), pageRevision({ ...page, content: '<p>New plan</p>' }));
  assert.equal(pageRevision({ ...page, truncated: true }), null);
  assert.equal(appendDiff('First\r\nSecond'), '@@ Append at end of page @@\n+First\n+Second');
});
