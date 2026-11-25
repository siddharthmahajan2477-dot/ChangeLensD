import test from 'node:test';
import assert from 'node:assert/strict';
import { readActionTracking } from '../src/actions/tracking.js';
test('reads actual visible subtask status and owner, explicitly marking denied issue', async () => {
 const records = {'CL-1':{fields:{subtasks:[{key:'CL-2'},{key:'CL-3'}]}},'CL-2':{key:'CL-2',fields:{summary:'Review',status:{name:'To Do'},assignee:{displayName:'Owner'},duedate:'2026-12-01'}}};
 const result=await readActionTracking({rootKey:'CL-1',fetchIssue:async(key)=>{if(!records[key]) throw Error('denied');return records[key]}});
 assert.equal(result.actions[0].assignee,'Owner'); assert.equal(result.actions[0].dueDate,'2026-12-01'); assert.equal(result.actions[1].available,false); assert.equal(result.coverage.inaccessible,1);
});
test('missing subtask source remains unknown and result size is bounded', async () => {
 const empty=await readActionTracking({rootKey:'CL-1',fetchIssue:async()=>({fields:{}})}); assert.equal(empty.status,'unknown');
 const result=await readActionTracking({rootKey:'CL-1',maxActions:1,fetchIssue:async(key)=>key==='CL-1'?{fields:{subtasks:[{key:'CL-2'},{key:'CL-3'}]}}:{key,fields:{}}});
 assert.equal(result.coverage.truncated,true); assert.equal(result.actions.length,1);
});
