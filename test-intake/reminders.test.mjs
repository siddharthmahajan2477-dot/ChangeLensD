import test from 'node:test';
import assert from 'node:assert/strict';
import {processSubscription, subscriptionKey, validateSettings} from '../src/reminders/core.mjs';
const now=new Date('2026-11-23T10:00:00Z');
const sub={enabled:true,timeZone:'Asia/Kolkata',windowDays:2,accountId:'user-1',projectId:'12'};
const issue={id:'9',key:'CL-3',projectId:'12',assigneeId:'user-1',dueDate:'2026-11-24',statusCategory:'indeterminate'};
function setup(overrides={}) {
 const attempts=new Set(); const calls=[];
 const adapters={listIssues:async()=>({issues:[issue],partial:false}),getIssue:async()=>issue,getSubscription:async()=>sub,
 reserve:async(key)=>{if(attempts.has(key)) throw new Error('exists');attempts.add(key);},notify:async(_s,key)=>{calls.push(key);return 204;},record:async()=>{},...overrides};
 return {adapters,calls};
}
test('only opted-in current assignee is queued once across repeated invocations',async()=>{const {adapters,calls}=setup();assert.equal((await processSubscription(sub,adapters,now)).queued,1);assert.equal((await processSubscription(sub,adapters,now)).queued,0);assert.deepEqual(calls,['CL-3']);});
test('refuses when recipient changed, access fails or subscription revoked',async()=>{
 for(const adapters of [setup({getIssue:async()=>({...issue,assigneeId:'user-2'})}),setup({getIssue:async()=>{throw new Error('denied')}}),setup({getSubscription:async()=>({...sub,enabled:false})})]) {await processSubscription(sub,adapters.adapters,now);assert.equal(adapters.calls.length,0);}
});
test('unknown delivery is never retried after reservation',async()=>{const {adapters,calls}=setup({notify:async()=>{calls.push('attempt');throw new Error('timeout')}});assert.equal((await processSubscription(sub,adapters,now)).unknown,1);await processSubscription(sub,adapters,now);assert.equal(calls.length,1);});
test('bad settings fail closed and project/user keys differ',()=>{assert.throws(()=>validateSettings({...sub,timeZone:'bad-zone'}));assert.notEqual(subscriptionKey('user-1','1'),subscriptionKey('user-2','1'));assert.throws(()=>subscriptionKey('','1'));});
test('missing source or scan completeness stays unavailable or partial',async()=>{assert.equal((await processSubscription(sub,setup({listIssues:async()=>{throw new Error('down')}}).adapters,now)).status,'unavailable');assert.equal((await processSubscription(sub,setup({listIssues:async()=>({issues:[]})}).adapters,now)).partial,true);});
test('simultaneous workers use atomic reservation once',async()=>{const {adapters,calls}=setup();const results=await Promise.all([processSubscription(sub,adapters,now),processSubscription(sub,adapters,now)]);assert.equal(results.reduce((n,r)=>n+(r.queued??0),0),1);assert.equal(calls.length,1);});
test('late opt out prevents a queued email after reservation',async()=>{let reads=0;const {adapters,calls}=setup({getSubscription:async()=>++reads===1?sub:{...sub,enabled:false}});const result=await processSubscription(sub,adapters,now);assert.equal(result.queued,0);assert.equal(calls.length,0);});
