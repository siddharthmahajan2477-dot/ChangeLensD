import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

test('Jira notice requests cover all three kinds, suppress duplicates and skip waiting issues',async()=>{
 const bundle=await build({entryPoints:['src/backend/evidence-notices.js'],bundle:true,format:'cjs',platform:'node',external:['@forge/api','@forge/kvs'],write:false});
 const keys=new Set(),calls=[];
 const api={asUser:()=>({requestJira:async (_,options)=>{calls.push(JSON.parse(options.body));return {status:204};}})};
 const kvs={set:async key=>{if(keys.has(key))throw Error('duplicate');keys.add(key);}};
 const mod={exports:{}};
 new Function('module','exports','require',bundle.outputFiles[0].text)(mod,mod.exports,id=>{
   if(id==='@forge/api')return {...api,default:api,__esModule:true,route:(parts,...args)=>parts.join(args[0] || '')};
   if(id==='@forge/kvs')return {kvs};
   if(id==='node:crypto')return {createHash};
 });
 const {requestEvidenceNotice,criterionNoticeKind}=mod.exports;
 const issue={id:'1',key:'CLTEST-1',fields:{status:{name:'In Progress'}}};
 for(const kind of [criterionNoticeKind('Regression reproduced'),criterionNoticeKind('Result not received'),'fixed']){
   assert.equal(await requestEvidenceNotice(issue,kind,['user'],['run']),true);
   assert.equal(await requestEvidenceNotice(issue,kind,['user'],['run']),false);
 }
 issue.fields.status.name='Waiting on others';
 assert.equal(await requestEvidenceNotice(issue,'fixed',['user'],['other run']),false);
 assert.equal(calls.length,3);
 assert.deepEqual(calls.map(call=>call.to.users),Array(3).fill([{accountId:'user'}]));
});
