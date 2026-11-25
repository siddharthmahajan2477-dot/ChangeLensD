import test from 'node:test';
import assert from 'node:assert/strict';
import { activityWindow, projectActivity } from '../src/dashboard/activity.js';

test('rounds Jira timestamps to the display day and deduplicates work items', () => {
  const zone = 'Asia/Kolkata';
  const window = activityWindow(zone, new Date('2026-11-23T20:00:00Z'));
  const issue = { key: 'CLTEST-6', fields: { created: '2026-11-23T18:45:00.000+0000', summary: 'Test' } };
  const { days } = projectActivity({ isLast: true, issues: [issue, issue] }, window, zone);
  assert.equal(days.length, 28);
  assert.equal(days.at(-2).count, 0);
  assert.equal(days.at(-1).date, '2026-11-24');
  assert.equal(days.at(-1).count, 1);
  assert.deepEqual(days.at(-1).issues, [{ key: 'CLTEST-6', summary: 'Test' }]);
});

test('pagination and missing Jira data are reported as incomplete counts', () => {
  const zone = 'UTC';
  const window = activityWindow(zone, new Date('2026-11-24T00:00:00Z'));
  for (const response of [
    { issues: [], nextPageToken: 'next' },
    { issues: [{ key: 'CLTEST-6', fields: {} }], isLast: true }
  ]) {
    const result = projectActivity(response, window, zone);
    assert.equal(result.complete, false);
    assert.ok(result.days.every(day => day.count === null));
  }
});
