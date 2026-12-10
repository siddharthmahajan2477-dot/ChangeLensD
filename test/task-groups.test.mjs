import test from 'node:test';
import assert from 'node:assert/strict';
import { mapFeatures } from '../src/navigation/diagram-catalog.js';
import { taskGroups } from '../src/navigation/task-groups.js';
test('all existing features have exactly one home in the ten workflows', () => {
  const names = taskGroups.flatMap(group => group.features);
  assert.equal(taskGroups.length, 10);
  assert.equal(names.length, 68);
  assert.deepEqual(names.sort(), [...mapFeatures.keys()].sort());
});
