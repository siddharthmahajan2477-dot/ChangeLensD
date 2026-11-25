import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEvidence, commentBody, evidenceRequestBody, recentReports } from '../src/evidence/reports.js';
const report = { test: 'Payment integration', status: 'pass', reference: 'https://example.org/report', notes: 'Reviewed by QA' };
test('grouped evidence request creates one Jira comment and rejects duplicate or out-of-bounds checks', () => {
  const { body } = evidenceRequestBody({ checks: ' Smoke test\r\n\nRollback test ', context: ' Release review ' });
  assert.equal(body.content[1].content[0].text, 'Release review');
  assert.deepEqual(body.content[2].content.map(item => item.content[0].content[0].text), ['Smoke test', 'Rollback test']);
  assert.throws(() => evidenceRequestBody({ checks: 'Smoke\nsmoke' }), /once/);
  assert.throws(() => evidenceRequestBody({ checks: ' ' }), /1–12/);
  assert.throws(() => evidenceRequestBody({ checks: 'x'.repeat(2501) }), /too long/);
});
test('report becomes a Jira comment and is explicitly team-reported', () => {
  const result = commentBody(validateEvidence(report));
  assert.equal(result.body.type, 'doc');
  assert.match(JSON.stringify(result), /team-reported/);
  assert.match(JSON.stringify(result), /Payment integration/);
});
test('rejects invalid statuses and absent test names', () => {
  assert.throws(() => validateEvidence({ ...report, status: 'verified' }));
  assert.throws(() => validateEvidence({ ...report, test: ' ' }));
});
test('optional revision and environment are saved as team-reported context', () => {
  const body = commentBody(validateEvidence({ ...report, revision: ' rev-42 ', environment: 'staging' })).body;
  const [saved] = recentReports({ comments: [{ body }] }).reports;
  assert.match(saved.text, /Reported code revision: rev-42\nReported environment: staging/);
  assert.throws(() => validateEvidence({ ...report, revision: 'x'.repeat(121) }));
});
test('reports use visible Jira comments and preserve truncation information', () => {
  const body = commentBody(validateEvidence(report)).body;
  const result = recentReports({ total: 150, comments: [{ id: '10', author: { displayName: 'Tester' }, body }, { id: '11', body: { type: 'doc', content: [] } }] });
  assert.equal(result.reports.length, 1); assert.equal(result.reports[0].author, 'Tester');
  assert.equal(result.total, 150); assert.equal(result.scanned, 2);
  assert.throws(() => recentReports({}));
});
