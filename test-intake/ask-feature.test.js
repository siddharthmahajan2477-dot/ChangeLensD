import test from 'node:test';
import assert from 'node:assert/strict';
import {answerFeature} from '../src/navigation/feature-answer.js';
import {mapFeatures} from '../src/navigation/diagram-catalog.js';
const request=(feature,question='Iska kya use hai?')=>({context:{extension:{issue:{key:'CLTEST-3'}}},payload:{feature,question}});
test('every catalog feature answers in guide mode and identifies experiments',async()=>{
 for(const f of mapFeatures.values()){
  const result=await answerFeature(request(f.name),{},null,false);
  assert.equal(result.mode,'off');assert.ok(result.answer.length>10);
  if(f.status==='Experiment')assert.match(result.answer,/planned/);
 }
});
test('selected CRM question receives only accounts linked to this issue',async()=>{
 const ops={jiraCrm:async()=>({status:'ok',enabled:true,accounts:[{name:'Unrelated'}],issue:{accounts:[{name:'Linked'}]}})};
 const r=await answerFeature(request('Optional CRM','Kaunsa account linked hai?'),ops,async prompt=>{
  const input=JSON.parse(prompt.messages[1].content);
  assert.equal(input.question,'Kaunsa account linked hai?');assert.equal(input.source.feature,'Optional CRM');
  assert.match(input.source.facts,/Linked/);assert.doesNotMatch(input.source.facts,/Unrelated/);
  return {choices:[{message:{content:'Linked account hai.'}}]};
 },true);assert.equal(r.mode,'ai');
});
test('rejects missing selection and handles provider downtime without inventing records',async()=>{
 await assert.rejects(answerFeature(request('invalid'),{},null,true));
 await assert.rejects(answerFeature(request('Optional CRM',' '),{},null,true));
 const r=await answerFeature(request('Optional CRM'),{},async()=>{throw Error();},true);
 assert.equal(r.mode,'unavailable');assert.equal(r.facts,null);
});
