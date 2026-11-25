import test from 'node:test';
import assert from 'node:assert/strict';
import { validateChecklist, validateDecision, assessmentComment, decisionComment } from '../src/evidence/readiness.js';
const check = (status, reference = '') => ({ name: 'Integration test', status, reference });
test('all provided checks need a pass and evidence; output is not release authorization', () => {
  const pass = validateChecklist({ checks: [check('pass', 'https://example.org/test')] });
  assert.equal(pass.result.status, 'ready');
  assert.match(JSON.stringify(assessmentComment(pass)), /not a release authorization/);
  assert.equal(validateChecklist({ checks: [check('pass')] }).result.status, 'unknown');
  assert.equal(validateChecklist({ checks: [check('fail')] }).result.status, 'blocked');
  assert.equal(validateChecklist({ checks: [check('pending')] }).result.status, 'blocked');
});
test('empty and malformed checklists and decisions fail validation', () => {
  assert.throws(() => validateChecklist({ checks: [] }));
  assert.throws(() => validateChecklist({ checks: [check('passive')] }));
  assert.throws(() => validateDecision({ decision: 'proceed', reason: ' ' }));
  assert.throws(() => validateDecision({ decision: 'automatic', reason: 'ok' }));
});
test('human decision records reason without asserting authorization', () => {
  const body = decisionComment(validateDecision({ decision: 'hold', reason: 'Test failed' }));
  assert.match(JSON.stringify(body), /Test failed/);
  assert.match(JSON.stringify(body), /authorization and release execution are not verified/);
});
