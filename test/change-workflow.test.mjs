import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessIntake,
  changeDecision,
  elapsedMilliseconds,
  evaluateDeadline,
  evaluateReadiness,
  evidenceCurrency,
  evidenceProvenance,
  parseTimestamp,
} from '../src/domain/change-workflow.mjs';

const proof = { reference: 'jira://test-run/42', decisionRevision: 1 };
const requiredTest = { id: 'integration-test', required: true, status: 'pass', evidenceRequired: true, evidence: proof, decisionSensitive: true };

test('migration remains blocked for a failed test and unknown evidence', () => {
  const result = evaluateReadiness([
    { ...requiredTest, status: 'fail' },
    { id: 'qa-review', required: true, status: 'pass', evidenceRequired: true },
  ], { decisionRevision: 1 });
  assert.equal(result.status, 'blocked');
  assert.deepEqual(result.reasons, [
    { checkId: 'integration-test', code: 'check-failed' },
    { checkId: 'qa-review', code: 'evidence-missing' },
  ]);
});

test('required passing results need evidence; optional failures do not block', () => {
  assert.equal(evaluateReadiness([
    { ...requiredTest, evidence: undefined },
    { id: 'optional-scan', required: false, status: 'fail' },
  ], { decisionRevision: 1 }).status, 'unknown');
  assert.equal(evaluateReadiness([
    requiredTest,
    { id: 'optional-scan', required: false, status: 'fail' },
  ], { decisionRevision: 1 }).status, 'ready');
});

test('pending required work blocks; absent results and no requirements remain unknown', () => {
  assert.equal(evaluateReadiness([{ id: 'qa', required: true, status: 'pending' }]).status, 'blocked');
  assert.equal(evaluateReadiness([{ id: 'qa', required: true }]).status, 'unknown');
  assert.equal(evaluateReadiness([]).status, 'unknown');
  assert.equal(evaluateReadiness([{ id: 'qa', required: true, applicable: false, status: 'pass' }]).status, 'unknown');
  assert.throws(() => evaluateReadiness([{ id: 'qa', required: true, status: 'passed' }]), /invalid check status/);
});

test('a required check cannot be marked inapplicable without a documented waiver', () => {
  const check = { id: 'rollback', required: true, applicable: false };
  assert.deepEqual(evaluateReadiness([check]), {
    status: 'unknown', reasons: [{ checkId: 'rollback', code: 'waiver-missing-or-invalid' }],
  });
  assert.equal(evaluateReadiness([{ ...check, waiver: { reason: 'No deployment', approvedBy: 'lead', approvedAt: 'yesterday' } }]).status, 'unknown');
  assert.equal(evaluateReadiness([{ ...check, waiver: { reason: 'No deployment', approvedBy: 'lead', approvedAt: '2026-11-01T10:00:00Z' } }]).status, 'ready');
});

test('a new decision makes only decision-linked evidence stale until reviewed', () => {
  const original = { text: 'Manual migration', revision: 1 };
  const changed = changeDecision(original, 'Automatic migration', '2026-11-01T10:00:00Z');
  assert.equal(original.revision, 1);
  assert.equal(changed.revision, 2);
  assert.equal(evidenceCurrency(proof, { decisionSensitive: true, decisionRevision: changed.revision }), 'stale');
  assert.equal(evidenceCurrency(proof, { decisionSensitive: false, decisionRevision: changed.revision }), 'current');
  assert.deepEqual(evaluateReadiness([requiredTest], { decisionRevision: 2 }), {
    status: 'blocked', reasons: [{ checkId: 'integration-test', code: 'evidence-stale' }],
  });
  assert.equal(evaluateReadiness([{ ...requiredTest, evidence: { ...proof, decisionRevision: 2 } }], { decisionRevision: 2 }).status, 'ready');
  assert.equal(changeDecision(changed, 'Automatic migration', '2026-11-01T11:00:00Z').revision, 2);
});

test('missing or future decision revision cannot silently validate evidence', () => {
  assert.equal(evidenceCurrency({ reference: 'run' }, { decisionSensitive: true, decisionRevision: 2 }), 'unknown');
  assert.equal(evidenceCurrency({ reference: 'run', decisionRevision: 3 }, { decisionSensitive: true, decisionRevision: 2 }), 'unknown');
  assert.equal(evaluateReadiness([{ ...requiredTest, evidence: { reference: 'run' } }], { decisionRevision: 2 }).status, 'unknown');
});

test('manual links stay team-reported unless a trusted adapter provides verification', () => {
  assert.equal(evidenceProvenance(undefined), 'missing');
  assert.equal(evidenceProvenance({ reference: 'run-42', reporter: 'QA' }), 'team-reported');
  const asserted = { reference: 'run-42', verification: { source: 'ci', verifiedAt: '2026-11-01T10:00:00Z' } };
  assert.equal(evidenceProvenance(asserted), 'team-reported');
  assert.equal(evidenceProvenance(asserted, { trustedSources: ['ci'] }), 'system-verified');
  assert.throws(() => evidenceProvenance({ reference: 'run-42', verification: { source: 'ci', verifiedAt: 'not-a-date' } }, { trustedSources: ['ci'] }), /timestamp/);
});

test('elapsed time uses actual event timestamps and never invents missing data', () => {
  assert.equal(elapsedMilliseconds('2026-11-01T10:00:00+05:30', '2026-11-01T04:45:00Z'), 15 * 60 * 1000);
  assert.equal(elapsedMilliseconds(null, '2026-11-01T10:00:00Z'), null);
  assert.throws(() => elapsedMilliseconds('2026-11-01T10:00:00Z', '2026-11-01T09:00:00Z'), /precedes/);
  assert.throws(() => parseTimestamp('2026-11-01T10:00:00'), /timezone/);
  assert.throws(() => parseTimestamp('2026-02-31T10:00:00Z'), /invalid/);
  assert.throws(() => parseTimestamp('2026-11-01T24:00:00Z'), /invalid/);
});

test('deadline is unknown, on track, due soon, or overdue based on explicit clock input', () => {
  const due = '2026-11-01T10:00:00Z';
  const window = { reminderWindowMs: 60 * 60 * 1000 };
  assert.deepEqual(evaluateDeadline(null, '2026-11-01T08:00:00Z'), { status: 'unknown', remainingMs: null });
  assert.equal(evaluateDeadline(due, '2026-11-01T08:00:00Z', window).status, 'on-track');
  assert.equal(evaluateDeadline(due, '2026-11-01T09:00:00Z', window).status, 'due-soon');
  assert.equal(evaluateDeadline(due, '2026-11-01T10:00:00Z', window).status, 'due-soon');
  assert.equal(evaluateDeadline(due, '2026-11-01T10:00:01Z', window).status, 'overdue');
  assert.throws(() => evaluateDeadline(due, '2026-11-01T09:00:00Z', { reminderWindowMs: -1 }), /non-negative/);
});

test('same email event reuses the linked change instead of creating another', () => {
  const changes = [{ id: 'CL-1', title: 'Migrate API', service: 'Payment', sourceEvents: [{ source: 'jira-email', sourceId: 'MAIL-123' }] }];
  assert.deepEqual(assessIntake({ source: 'jira-email', sourceId: 'MAIL-123' }, changes), {
    action: 'reuse', changeId: 'CL-1', reason: 'same-source-event',
  });
});

test('possible cross-channel duplicates require review, not an automatic merge', () => {
  const changes = [{ id: 'CL-1', title: 'Migrate API', service: 'Payment', sourceEvents: [{ source: 'email', sourceId: '1' }] }];
  assert.deepEqual(assessIntake({ source: 'form', sourceId: '2', title: ' migrate   api ', service: 'PAYMENT' }, changes), {
    action: 'review', candidates: ['CL-1'], reason: 'possible-duplicate',
  });
  assert.equal(assessIntake({ source: 'form', sourceId: '3', title: 'New endpoint', service: 'Payment' }, changes).action, 'create');
  assert.equal(assessIntake({ title: 'Incomplete' }, changes).reason, 'missing-service-or-title');
});

test('conflicting identical source identities require human review', () => {
  const sourceEvents = [{ source: 'email', sourceId: '123' }];
  const existing = [{ id: 'CL-1', sourceEvents }, { id: 'CL-2', sourceEvents }];
  assert.deepEqual(assessIntake({ source: 'email', sourceId: '123' }, existing), {
    action: 'review', candidates: ['CL-1', 'CL-2'], reason: 'conflicting-source-event',
  });
});
