import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSubtask, buildSubtask } from '../src/evidence/subtask.js';
test('selected owner and deadline use native Jira fields', () => {
 const subtask=validateSubtask({issueType:'101',summary:' Review tests ',assignee:'user-123',dueDate:'2026-11-30'});
 const fields=buildSubtask('12','CL-3',subtask).fields;
 assert.equal(fields.parent.key,'CL-3'); assert.deepEqual(fields.assignee,{accountId:'user-123'}); assert.equal(fields.duedate,'2026-11-30'); assert.equal(fields.summary,'Review tests');
});
test('invalid inputs fail and optional fields stay absent', () => {
 assert.throws(() => validateSubtask({issueType:'123',summary:'ok',assignee:'',dueDate:'2026-02-30'}));
 const fields=buildSubtask('1','X-1',validateSubtask({issueType:'123',summary:'ok',assignee:'',dueDate:''})).fields;
 assert.equal('assignee' in fields,false); assert.equal('duedate' in fields,false);
});
