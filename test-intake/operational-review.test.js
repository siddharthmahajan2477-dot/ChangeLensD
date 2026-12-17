import test from 'node:test';
import assert from 'node:assert/strict';
import { operationalReview, recentOperationalReviews, openExceptions } from '../src/evidence/operational-review.js';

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

test('scheduled exceptions use dated Jira fields, ignore dates in multiline reasons and respect newer closes', () => {
  const input = { kind:'workaround', state:'open', reference:'CASE-7', owner:'Reviewer',
    reason:'Temporary fix\nReview date: 2026-12-15', due:'2026-12-20' };
  const now = '2026-12-14T12:00:00Z';
  const opening = {...operationalReview(input, true, now), created:now};
  assert.deepEqual(openExceptions({comments:[opening],total:1}).rows, [{reference:'CASE-7',due:'2026-12-20'}]);
  const closed = {...operationalReview({...input,state:'remove',evidence:'TEST-1'},true,now),created:'2026-12-15T12:00:00Z'};
  assert.deepEqual(openExceptions({comments:[opening,closed],total:2}).rows, []);
});
