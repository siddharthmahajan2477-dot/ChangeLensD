import test from 'node:test';
import assert from 'node:assert/strict';
import { readCreateFieldPage } from '../src/intake/metadata.js';
test('reads documented Jira create metadata fields', () => {
  const fields = [{fieldId:'assignee'}, {fieldId:'duedate'}, {fieldId:'priority',allowedValues:[{id:'3',name:'Medium'}]}];
  assert.deepEqual(readCreateFieldPage({fields, total:3}), fields);
  assert.deepEqual(readCreateFieldPage({values:fields}), fields);
  assert.throws(() => readCreateFieldPage({}));
});
