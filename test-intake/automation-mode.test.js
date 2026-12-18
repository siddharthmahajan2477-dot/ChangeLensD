import test from 'node:test';
import assert from 'node:assert/strict';
import { automationActions, automationEnabled, automationSettings, validateAutomationSettings } from '../src/config/automation-mode.js';
import { applyWorkflow } from '../src/config/workflow.js';

const choices = enabled => Object.fromEntries(Object.keys(automationActions).map(key => [key, enabled]));
const rule = { service: 'Checkout', owner: 'suggested-owner', tasks: ['Review evidence'], subtaskType: '10001' };
const workflow = { rules: [rule], approvers: ['release-approver'] };

test('project modes resolve automatic actions without discarding custom settings', () => {
  const custom = { ...choices(false), createSubtasks: true };
  const manual = automationSettings({ mode: 'manual', custom });
  const automated = automationSettings({ mode: 'automated', custom });
  const selected = automationSettings({ mode: 'custom', custom });
  for (const action of Object.keys(automationActions)) {
    assert.equal(automationEnabled(manual, action), false);
    assert.equal(automationEnabled(automated, action), true);
    assert.equal(automationEnabled(selected, action), action === 'createSubtasks');
  }
  assert.deepEqual(automated.custom, custom);
  assert.equal(automationEnabled(automated, 'approveRollback'), false);
});

test('existing projects keep their configured behavior and corrupt settings pause automations', () => {
  const existing = automationSettings(null);
  assert.equal(existing.inherited, true);
  assert.equal(automationEnabled(existing, 'emailIntake'), true);
  assert.throws(() => validateAutomationSettings({ mode: 'custom', custom: { emailIntake: 'yes' } }));
  assert.equal(automationEnabled(automationSettings({ mode: 'automated' }), 'emailIntake'), false);
});

test('owner assignment and subtask creation can be controlled independently', () => {
  const selected = automationSettings({ mode: 'custom', custom: { ...choices(false), createSubtasks: true } });
  assert.deepEqual(applyWorkflow({ service: 'Checkout', assignee: 'chosen-by-user' }, workflow, selected),
    { change: { service: 'Checkout', assignee: 'chosen-by-user' }, rule });
  assert.equal(applyWorkflow({ service: 'Checkout' }, workflow, selected).change.assignee, '');
  const manual = automationSettings({ mode: 'manual', custom: choices(true) });
  assert.equal(applyWorkflow({ service: 'Checkout' }, workflow, manual).rule, undefined);
});
