import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWorkflow, applyWorkflow, mayRecordDecision, runConfiguredTasks } from '../src/config/workflow.js';
import { validateChecklist } from '../src/evidence/readiness.js';
import { latestChecklist, stateComment } from '../src/evidence/checklist-state.js';

const rule = { service: ' Checkout ', owner: 'test-owner', subtaskType: '1001', tasks: ['QA', 'Rollback'] };
const config = validateWorkflow({ rules: [rule], approvers: ['test-approver'] });

test('service rule defaults preserve an explicitly selected assignee', () => {
  assert.equal(applyWorkflow({ service: 'checkout' }, config).change.assignee, 'test-owner');
  assert.equal(applyWorkflow({ service: 'checkout', assignee: 'manual' }, config).change.assignee, 'manual');
  assert.equal(applyWorkflow({ service: 'API' }, config).rule, undefined);
  assert.throws(() => validateWorkflow({ rules: [rule, { ...rule, service: 'CHECKOUT' }], approvers: [] }));
});

test('proceed requires a configured approver and configured projects reject other authors', () => {
  assert.equal(mayRecordDecision('proceed', 'test-approver', config), true);
  assert.equal(mayRecordDecision('hold', 'test-owner', config), false);
  assert.equal(mayRecordDecision('proceed', 'test-owner', { approvers: [] }), false);
  assert.equal(mayRecordDecision('hold', 'test-owner', { approvers: [] }), true);
});

test('subtask failure preserves earlier success and makes no automatic retry', async () => {
  const calls = [];
  const results = await runConfiguredTasks(rule, async summary => {
    calls.push(summary);
    if (summary === 'Rollback') throw new Error('timeout');
    return 'CLTEST-9';
  });
  assert.deepEqual(calls, ['QA', 'Rollback']);
  assert.deepEqual(results.map(result => result.status), ['created', 'unconfirmed']);
});

test('revision and environment freshness survive Jira snapshot reload', () => {
  const target = { revision: 'rev-2', environment: 'staging' };
  const check = { name: 'QA', status: 'pass', reference: 'report' };
  const assess = detail => validateChecklist({ target, checks: [{ ...check, ...detail }] });
  assert.equal(assess({ revision: 'rev-2', environment: 'Staging' }).result.status, 'ready');
  assert.equal(assess({ revision: 'rev-2' }).result.status, 'unknown');
  for (const detail of [{ revision: 'rev-1', environment: 'staging' }, { revision: 'rev-2', environment: 'prod' }]) {
    const assessment = assess(detail);
    assert.equal(assessment.result.status, 'blocked');
    assert.equal(assessment.result.reasons[0].code, 'evidence-stale');
    const result = latestChecklist({ total: 1, comments: [{ id: '1', body: stateComment(assessment, null).body }] });
    assert.deepEqual(result.target, target);
    assert.deepEqual(result.checks[0], { ...check, ...detail });
  }
});
