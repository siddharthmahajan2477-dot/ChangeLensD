import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseBrief} from '../src/release/brief.js';
const release={status:'blocked',owner:'Reviewer',priorApproval:true,ci:{status:'blocked',link:'https://bitbucket.org/team/project/pipelines/results/3'},checks:{status:'unknown'}};
test('disabled brief uses visible sources without calling the model',async()=>{
 let calls=0;
 const result=await releaseBrief(release,'CLTEST-3',()=>{calls++;},false);
 assert.equal(calls,0);assert.equal(result.mode,'disabled');assert.match(result.rows[0].text,/differs/);
 assert.equal(result.rows.find(r=>r.id==='ci').url,release.ci.link);
});
test('model can reorder findings while retaining owner, sources and release facts',async()=>{
 const result=await releaseBrief(release,'CLTEST-3',async prompt=>{
   assert.ok(!JSON.stringify(prompt).includes('Reviewer'));
   return {choices:[{message:{content:'["checklist","ci"]'}}]};
 },true);
 assert.equal(result.mode,'ai');assert.deepEqual(result.rows.map(r=>r.id),['change','state','checklist','ci','owner']);
});
test('fabricated, missing or duplicated findings and provider errors use the evidence fallback',async()=>{
 for(const content of ['["invented","ci"]','[]','["ci","ci"]','malformed']){
   assert.equal((await releaseBrief(release,'CLTEST-3',async()=>({choices:[{message:{content}}]}),true)).mode,'unavailable');
 }
 assert.equal((await releaseBrief(release,'CLTEST-3',async()=>{throw Error('quota');},true)).mode,'unavailable');
 await assert.rejects(releaseBrief(release,'../external',null,false));
});
