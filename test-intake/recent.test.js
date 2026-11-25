import test from 'node:test';
import assert from 'node:assert/strict';
import { recentIssuesRequest, normalizeIssues } from '../src/dashboard/recent.js';
test('recent work is scoped to the trusted project id', () => {
  assert.equal(recentIssuesRequest('12345').jql, 'project = 12345 ORDER BY updated DESC');
  assert.throws(() => recentIssuesRequest('123 OR project = 5'));
});
test('Jira fields are displayed without inventing absent values and pagination is disclosed', () => {
  const result = normalizeIssues({ issues: [{ key: 'CL-1', fields: { summary: 'Test', status: { name: 'To Do' }, assignee: null, priority: null, duedate: null } }], nextPageToken: 'more' });
  assert.equal(result.issues[0].status, 'To Do'); assert.equal(result.issues[0].assignee, 'Unassigned or unavailable');
  assert.equal(result.issues[0].priority, 'Unknown'); assert.equal(result.hasMore, true);
  assert.throws(() => normalizeIssues({}));
});
