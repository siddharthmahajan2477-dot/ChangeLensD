import test from 'node:test';
import assert from 'node:assert/strict';
import {readTaskEvidence} from '../src/backend/workflow-evidence.js';
test('workflow ticks come from issue evidence and failed reads remain visible',async()=>{
 const req={context:{extension:{issue:{key:'TEST-1'}}}};
 const ops={
 getReleaseReadiness:async()=>({target:{commit:'a',artifact:'d'},environment:'dev'}),
 getOwnerAcknowledgement:async()=>({assigned:true,at:null}),
 getIntakeReceipt:async()=>({status:'recorded'}),
 getIssueContext:async()=>({links:[{key:'TEST-2'}],subtasks:[]}),
 getReleaseOutcomes:async()=>({rows:[{kind:'deployment',subject:{artifact:'other',commit:'a',environment:'dev'}}]}),
 jiraCrm:async()=>({status:'ok',issue:{accounts:[]}}),
 getConnectionSettings:async()=>{throw Error('Unavailable');}
 };
 const evidence=await readTaskEvidence(req,ops,async()=>null);
 assert.deepEqual(evidence.tasks.map(x=>[x.feature,x.complete]),[['Owner Acknowledgement',false],['Automatic Jira Intake',true],['Linked Work and Subtask Tracking',true]]);
 assert.deepEqual(evidence.unavailable,['Release settings']);
});
