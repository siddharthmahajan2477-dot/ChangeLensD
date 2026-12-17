import test from 'node:test';
import assert from 'node:assert/strict';
import {tasksForIssue} from '../src/navigation/issue-tasks.js';
test('task completion follows evidence for the selected candidate',()=>{
  const data={status:'found',commit:'a',criteria:[{verdict:'Verified',commit:'a'}]};
  const states=()=>tasksForIssue(data).map(row=>row.complete);
  assert.deepEqual(states(),[true,true,true]);
  data.commit='b';
  assert.deepEqual(states(),[true,true,false]);
  data.criteria[0].verdict='No test linked';
  assert.deepEqual(states(),[true,false,false]);
});
test('empty and unreadable checklists have distinct task states',()=>{
  assert.deepEqual(tasksForIssue({status:'none',criteria:[]}).map(row=>row.complete),[false]);
  const release = { tasks:[{title:'Review release',complete:true}] };
  for (const status of ['unavailable', 'invalid', 'incomplete', 'conflicting']) {
    assert.deepEqual(tasksForIssue({status,criteria:[]},release).map(row=>row.complete),[false,true]);
  }
});
test('artifact approval only ticks on the current ready commit',()=>{
  const data={status:'found',criteria:[],commit:'current',runId:'run'};
  const release={status:'ready',artifact:'digest',commit:'current',runId:'run',approval:{at:'now'}};
  assert.equal(tasksForIssue(data,release).at(-1).complete,true);
  assert.equal(tasksForIssue(data,{...release,commit:'previous'}).at(-1).complete,false);
  assert.equal(tasksForIssue(data,{...release,runId:'other'}).at(-1).complete,false);
});
