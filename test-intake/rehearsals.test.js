import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {assessRun,rehearsals,followupName} from '../src/release/rehearsals.js';
import {verifyEvidence} from '../src/release/signed-evidence.js';
import {mapFeatures} from '../src/navigation/diagram-catalog.js';

test('all five workflows are reachable and signed CI stages execute with real local commits',()=>{
 const dir=mkdtempSync(join(tmpdir(),'cl-ci-test-'));
 const git=(...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 try{
  git('init','-q');git('config','user.email','test@localhost');git('config','user.name','Test');
  const commit=(file)=>{writeFileSync(join(dir,file),'test');git('add',file);git('commit','-qm',file);return git('rev-parse','HEAD');};
  const base=commit('base');git('checkout','-qb','left');const a=commit('a');git('checkout','-qb','right',base);const b=commit('b');
  const suite=join(dir,'suite.cjs');writeFileSync(suite,"const fs=require('node:fs'); if(process.env.CL_STAGE==='known bad'||(fs.existsSync('a')&&fs.existsSync('b')))process.exit(1);");
  const keys=generateKeyPairSync('ed25519'),secret=keys.privateKey.export({type:'pkcs8',format:'der'}).toString('base64url'),pub=keys.publicKey.export({type:'spki',format:'der'}).toString('base64url');
  for(const [feature,spec] of Object.entries(rehearsals)){
   const config={feature,repository:dir,secondRepository:dir,check:suite,reference:'Test commitment',versions:{a,b,base,baseA:base,baseB:base,bad:base,fixed:a,candidate:b,before:base,rollout:b}};
   const file=join(dir,'config.json'),out=join(dir,'run.cl1');writeFileSync(file,JSON.stringify(config));
   execFileSync(process.execPath,[resolve('scripts/run-rehearsal.mjs'),file,out],{env:{...process.env,CL_REHEARSAL_SIGNING_KEY:secret},stdio:'pipe'});
   const rec=verifyEvidence(readFileSync(out,'utf8').trim(),pub);
   assert.deepEqual(rec.steps.map(s=>s.stage),spec.stages);
   const result=assessRun(feature,rec);
   if(spec.id==='pair')assert.equal(result,'Combined change failed');
   if(spec.id==='incident')assert.equal(result,'Candidate passed regression check');
   rec.steps[0].result='untested';assert.equal(assessRun(feature,rec),'Inconclusive');
   assert.equal(mapFeatures.get(feature).status,feature === 'Replay a resolved incident' ? 'verified' : 'beta');
  }
  assert.equal(mapFeatures.get(followupName).status,'beta');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
