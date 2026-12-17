import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
test('verified deployment reminder, owner-reviewed email and attributed customer reply',async()=>{
 const values=new Map(),calls=[];
 const account={id:'account',name:'Customer',owner:{accountId:'owner'},contacts:[{email:'customer@example.org'}],links:[{issueId:'12'}]};
 const deployment={kind:'deployment',state:'deployed',eventId:'deploy',at:null,subject:{artifact:'digest'},deploymentId:'d',approval:'approval'};
 const deps={
  route:(parts,...args)=>parts.reduce((s,p,i)=>s+p+(args[i]??''),''),
  api:{asUser:()=>({requestJira:async path=>({ok:true,json:async()=>path.includes('mypermissions')?{permissions:{EDIT_ISSUES:{havePermission:true}}}:{id:'12',key:'A-1',fields:{project:{id:'1'}}}})}),asApp:()=>({requestJira:async()=>{calls.push('notify');return {ok:true};}})},
  kvs:{get:async k=>values.get(k),set:async(k,v,opt)=>{if(opt&&values.has(k))throw Error('duplicate');values.set(k,v);},query:()=>({where:(_,prefix)=>({limit:()=>({getMany:async()=>({results:[...values].filter(([k])=>k.startsWith(prefix)).map(([,value])=>({value}))})})})})},
  WhereConditions:{beginsWith:x=>x},crmStore:()=>({load:async()=>({enabled:true,accounts:[account]})}),
  jiraCrm:async({payload})=>payload.action==='account'?{account}:{status:'ok',enabled:true,issue:{accounts:[account]}},
  getReleaseOutcomes:async()=>({rows:[deployment]}),publishReporterUpdate:async r=>{calls.push(r.payload.text);return {accepted:true};}
 };
 const mocked=new Set(['@forge/api','@forge/kvs','./forge.js','../crm/store.js','../crm/forge.js','./outcomes-forge.js','../mail-intake/correspondence.js']);
 const bundle=await build({entryPoints:['src/release/rehearsal-forge.js'],bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'provider-fixture',setup(b){b.onResolve({filter:/.*/},a=>mocked.has(a.path)?{path:a.path,external:true}:null);}}]});
 const apiModule={exports:{}};new Function('module','exports','require',bundle.outputFiles[0].text)(apiModule,apiModule.exports,id=>mocked.has(id)?{__esModule:true,default:deps.api,...deps.api,...deps}:require(id));
 const {rehearsal,notifyPromiseOwners,capturePromiseReply}=apiModule.exports;
 const context={accountId:'owner',extension:{project:{id:'1'},issue:{id:'12'}}};
 const act=(action,extra={},actor=context)=>rehearsal({context:actor,payload:{feature:'Customer promise follow-up and outcome',accountId:'account',action,...extra}});
 await assert.rejects(act('watch',{}, {...context,accountId:'other'}),/owner/);
 await act('watch');deployment.at=new Date(Date.now()+1).toISOString();await notifyPromiseOwners('12','1',deployment);await notifyPromiseOwners('12','1',deployment);
 assert.deepEqual(calls,['notify']);
 await assert.rejects(act('publish',{text:'Update',eventId:'deploy'}),/contact/);
 values.set('cl-thread:12',{sender:'customer@example.org'});
 await act('publish',{text:'Update',eventId:'deploy'});
 const tagged=calls.at(-1);assert.match(tagged,/CL-PROMISE-/);
 await capturePromiseReply('12','wrong@example.org','a','21',tagged);
 await capturePromiseReply('12','customer@example.org','b','22','unrelated');
 assert.equal((await act('read')).replies.length,0);
 await capturePromiseReply('12','customer@example.org','c','23',tagged);
 await capturePromiseReply('12','customer@example.org','c','23',tagged);
 assert.deepEqual((await act('read')).replies.map(r=>r.commentId),['23']);
});
