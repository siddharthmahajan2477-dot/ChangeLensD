import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyEdit,receiptRules} from '../src/backend/edit-catalog.js';
const ctx={extension:{project:{id:'12'},issue:{key:'TEST-2'}}};
test('native result contracts produce only confirmed receipts',()=>{
 for(const name of Object.keys(receiptRules)) assert.equal(classifyEdit(name,ctx,{}, {status:'rejected'}),null);
 assert.equal(classifyEdit('saveTeamAction',ctx,{}, {saved:true}).scope,'issue:TEST-2');
 assert.equal(classifyEdit('approveReleaseSnapshot',ctx,{}, {at:'now'}).scope,'issue:TEST-2');
});
test('private data remains out of shared receipts and project operations keep project scope',()=>{
 const edit=classifyEdit('createPrivateNote',ctx,{}, {code:'sensitive',expires:'later'});
 assert.deepEqual(edit,{scope:'project:12',label:'Private note created'});
 assert.equal(classifyEdit('saveReleasePolicy',ctx,{}, {saved:true}).scope,'project:12');
});
test('project intake routes to the created issue and release values come from successful saves',()=>{
 const project={extension:{project:{id:'12'}}};
 assert.equal(classifyEdit('submitChange',project,{}, {status:'created',issueKey:'TEST-4'}).scope,'issue:TEST-4');
 const commit='a'.repeat(40);
 assert.equal(classifyEdit('saveReleaseTarget',ctx,{commit},{saved:true}).value,commit);
});
