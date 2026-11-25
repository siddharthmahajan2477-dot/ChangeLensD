import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReadiness } from '../src/domain/change-workflow.mjs';
import { activityMap } from '../src/domain/activity-map.mjs';

test('a passing test from a different code revision blocks readiness for review', () => {
  const checks = [{ id: 'integration', required: true, status: 'pass', evidenceRequired: true, codeRevisionSensitive: true, evidence: { reference: 'test-run-1', codeRevision: 'commit-A' } }];
  assert.equal(evaluateReadiness(checks, { codeRevision: 'commit-A' }).status, 'ready');
  assert.deepEqual(evaluateReadiness(checks, { codeRevision: 'commit-B' }), { status: 'blocked', reasons: [{ checkId: 'integration', code: 'evidence-stale' }] });
  assert.equal(evaluateReadiness(checks, {}).status, 'unknown');
  assert.equal(evaluateReadiness([{ ...checks[0], evidence: { reference: 'manual' } }], { codeRevision: 'commit-A' }).status, 'unknown');
});

test('calendar uses configured timezone and counts each change only once per date', () => {
  const data = [
    { id: 'A', at: '2026-11-01T20:00:00Z', status: 'ready' },
    { id: 'A', at: '2026-11-01T21:00:00Z', status: 'blocked' },
    { id: 'B', at: '2026-11-02T06:00:00Z', status: 'pending' },
  ];
  assert.deepEqual(activityMap(data, ['2026-11-01', '2026-11-02'], { timeZone: 'Asia/Kolkata', coverageComplete: true }), [
    { date: '2026-11-01', count: 0, observedCount: 0, status: 'empty', coverage: 'complete' },
    { date: '2026-11-02', count: 2, observedCount: 2, status: 'blocked', coverage: 'complete' },
  ]);
});

test('partial data never reports zero or a definitive readiness status', () => {
  assert.deepEqual(activityMap([], ['2026-11-02'], { timeZone: 'UTC', coverageComplete: false }), [
    { date: '2026-11-02', count: null, observedCount: 0, status: 'unknown', coverage: 'partial' },
  ]);
  assert.throws(() => activityMap([], ['2026-02-30'], { timeZone: 'UTC', coverageComplete: true }), TypeError);
  assert.throws(() => activityMap([], ['2026-11-02'], { timeZone: 'UTC' }), TypeError);
});
