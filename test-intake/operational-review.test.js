import test from 'node:test';
import assert from 'node:assert/strict';
import { operationalReview, recentOperationalReviews } from '../src/evidence/operational-review.js';

const today = '2026-11-24T12:30:00Z';
const record = { kind: 'workaround', state: 'open', reference: 'SAFE-5', owner: 'Service team',
  reason: 'Use the previous configuration until the next review.', due: '2026-11-25' };

test('operational records require a valid follow-up date and reject unrelated states', () => {
  assert.match(JSON.stringify(operationalReview(record, false, today)), /Review date: 2026-11-25/);
  assert.throws(() => operationalReview({ ...record, due: '2026-11-23' }, false, today), /today or later/);
  assert.throws(() => operationalReview({ ...record, due: '2027-02-29' }, false, today), /valid review date/);
  assert.throws(() => operationalReview({ ...record, state: 'tested' }, true, today), /state for this record type/);
});

test('material review outcomes require both a configured approver and a reference to actual evidence', () => {
  const decision = { ...record, kind: 'vulnerability', state: 'unaffected', reference: 'CVE-TEST' };
  assert.throws(() => operationalReview(decision, false, today), /configured release approver/);
  assert.throws(() => operationalReview(decision, true, today), /Evidence reference/);
  const { body } = operationalReview({ ...decision, evidence: 'Verified component inventory in Jira' }, true, today);
  assert.match(JSON.stringify(body), /Evidence \(team-reported\)/);
});

test('review history retains source comment attribution and reports truncated coverage', () => {
  const { body } = operationalReview(record, false, today);
  const result = recentOperationalReviews({ total: 101, comments: [
    { id: '1', body: { type: 'doc', content: [] } },
    { id: '83', body, author: { displayName: 'Reviewer' }, created: today }
  ] });
  assert.equal(result.partial, true);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].commentId, '83');
  assert.equal(result.rows[0].author, 'Reviewer');
  assert.match(result.rows[0].text, /SAFE-5/);
});
