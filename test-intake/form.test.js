import test from 'node:test';
import assert from 'node:assert/strict';
import { validateChange, buildIssuePayload } from '../src/intake/form.js';
const sample = { issueType: '10001', summary: 'Migrate payment API', service: 'Payments', reason: 'Provider retirement', deadline: '', evidence: '', priority: '', assignee: '' };
test('maps selected owner, priority and due date to native Jira fields', () => {
  const change = validateChange({ ...sample, summary: '  Migrate payment API  ', deadline: '2027-01-28', priority: '3', assignee: 'account-123' });
  const payload = buildIssuePayload('12345', change);
  assert.equal(payload.fields.project.id, '12345'); assert.equal(payload.fields.summary, 'Migrate payment API');
  assert.equal(payload.fields.duedate, '2027-01-28'); assert.deepEqual(payload.fields.assignee, { accountId: 'account-123' }); assert.deepEqual(payload.fields.priority, { id: '3' });
  assert.match(JSON.stringify(payload.fields.description), /Provider retirement/);
});
test('optional fields are omitted rather than invented', () => {
  const fields = buildIssuePayload('123', validateChange(sample)).fields;
  assert.equal('duedate' in fields, false); assert.equal('assignee' in fields, false); assert.equal('priority' in fields, false);
});
test('rejects invalid dates, ids, missing values and oversized input', () => {
  for (const invalid of [{ ...sample, deadline: '2026-02-30' }, { ...sample, deadline: 'no' }, { ...sample, priority: '../x' }, { ...sample, summary: ' ' }, { ...sample, issueType: '../other' }, { ...sample, reason: 'x'.repeat(4001) }, { ...sample, service: null }]) assert.throws(() => validateChange(invalid));
});
