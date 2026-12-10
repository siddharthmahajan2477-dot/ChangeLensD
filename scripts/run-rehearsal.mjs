// Run in a disposable CI job with trusted local checkouts and a team-owned Node test driver.
import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {rehearsals,assessRun} from '../src/release/rehearsals.js';
import {signEvidence} from '../src/release/signed-evidence.js';
const [configPath,outputPath,mode]=process.argv.slice(2);
if(mode && mode !== '--incident-gate')throw Error('Unknown runner option.');
const gate = mode === '--incident-gate';
if(!outputPath)throw Error('Usage: node scripts/run-rehearsal.mjs config.json report.cl1');
const cfg=JSON.parse(readFileSync(configPath,'utf8'));
const spec=rehearsals[cfg.feature];
if(!spec)throw Error('Unknown rehearsal.');
const suite=resolve(cfg.check),suiteHash=createHash('sha256').update(readFileSync(suite)).digest('hex');
if(gate && (spec.id !== 'incident' || !/^[0-9a-f]{64}$/.test(cfg.reviewedSuiteSha256) || suiteHash !== cfg.reviewedSuiteSha256)){
 throw Error('The incident gate requires the reviewed check driver digest.');
}
let binding;
if (cfg.criterion !== undefined) {
 const { snapshotId, checkId } = cfg.criterion ?? {};
 const runId = (process.env.BITBUCKET_PIPELINE_UUID ?? '').replace(/^\{(.*)\}$/, '$1').toLowerCase();
 if (!gate || typeof snapshotId !== 'string' || !/^[1-9][0-9]{0,19}$/.test(snapshotId)
     || typeof checkId !== 'string' || !/^(?:[1-9]|1[0-9]|20)$/.test(checkId)
     || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(runId)) {
   throw Error('A criterion receipt requires incident gate mode, a saved checklist item and the Bitbucket pipeline UUID.');
 }
 binding = { snapshotId, checkId, runId };
}
const secret=process.env.CL_REHEARSAL_SIGNING_KEY;
if(!secret)throw Error('Set CL_REHEARSAL_SIGNING_KEY in the trusted CI job.');
delete process.env.CL_REHEARSAL_SIGNING_KEY;
const root=mkdtempSync(join(tmpdir(),'changelens-rehearsal-'));
function git(dir,...args){
 const r=spawnSync('git',['-C',dir,...args],{encoding:'utf8',timeout:90000});
 if(r.status!==0)throw Error('Git operation failed: '+args[0]+': '+(r.stderr||r.error||'unknown'));
 return r.stdout.trim();
}
function rev(dir,value){
 if(!/^[a-f0-9]{40}$/.test(value)||git(dir,'rev-parse','--verify',value+'^{commit}')!==value)throw Error('Use an exact local commit.');
 return value;
}
function checkoutSpace(source,destination){
 git(root,'init','-q',destination);
 const objects=git(resolve(source),'rev-parse','--path-format=absolute','--git-path','objects');
 writeFileSync(join(destination,'.git','objects','info','alternates'),objects.replaceAll('\\','/')+'\n');
}
try{
 const primary=join(root,'primary');checkoutSpace(cfg.repository,primary);
 const secondary=join(root,'secondary');
 if(spec.id==='rollout')checkoutSpace(cfg.secondRepository,secondary);
 const versions=cfg.versions;
 let matrix;
 if(spec.id==='pair'){
   const [base,a,b]=['base','a','b'].map(k=>rev(primary,versions[k]));
   if(new Set([base,a,b]).size!==3||git(primary,'merge-base',a,b)!==base)throw Error('Use distinct changes with their actual common base.');
   matrix=[[base],[a],[b],[a]];
 }else if(spec.id==='rollout'){
   const a=rev(primary,versions.a),a0=rev(primary,versions.baseA),b=rev(secondary,versions.b),b0=rev(secondary,versions.baseB);
   if(a===a0||b===b0)throw Error('Select two distinct service updates.');
   matrix=[[a0,b0],[a,b0],[a,b],[a,b0],[a0,b0],[a0,b],[a,b],[a0,b]];
 }else{
   const keys=spec.id==='incident'?['bad','fixed','candidate']:['before','rollout','fixed'];
   matrix=keys.map(k=>[rev(primary,versions[k])]);
   if(matrix[0][0]===matrix[1][0])throw Error('Select distinct control commits.');
 }
 const steps=[],state=join(root,'journey');mkdirSync(state);
 for(const [i,commits] of matrix.entries()){
   git(primary,'checkout','--quiet','--detach','--force',commits[0]);git(primary,'clean','-ffdx');
   if(commits[1]){git(secondary,'checkout','--quiet','--detach','--force',commits[1]);git(secondary,'clean','-ffdx');}
   let result;
   if(spec.id==='pair'&&i===3){
     try{git(primary,'-c','user.name=ChangeLens CI','-c','user.email=ci@localhost','merge','--no-ff','--no-edit',versions.b);commits[0]=git(primary,'rev-parse','HEAD');}
     catch{result=git(primary,'ls-files','-u')?'conflict':'untested';}
   }
   if(spec.id==='rollout'&&i===4){rmSync(state,{recursive:true});mkdirSync(state);}
   const artifactFile=join(root,'artifact-'+i+'.txt');
   if(!result){
     const run=spawnSync(process.execPath,[suite],{cwd:primary,stdio:'inherit',timeout:300000,env:{...process.env,CL_STAGE:spec.stages[i],CL_REHEARSAL_ARTIFACT_FILE:artifactFile,CL_SECONDARY:commits[1]?secondary:'',CL_JOURNEY_STATE:state}});
     // The gate driver reserves 42 for the reviewed incident assertion.
     const assertionFailure = gate ? 42 : 1;
     result=run.status===0?'pass':run.status===assertionFailure?'fail':'untested';
   }
   const artifact=existsSync(artifactFile)?readFileSync(artifactFile,'utf8').trim():null;
   if(artifact&&!/^sha256:[a-f0-9]{64}$/.test(artifact))throw Error('Expected one SHA-256 artifact digest from the check driver.');
   steps.push({stage:spec.stages[i],commits,result,...(artifact?{artifact}:{})});
 }
 const record={kind:'rehearsal',type:spec.id,installationId:cfg.installationId,projectId:cfg.projectId,issueKey:cfg.issueKey,repoUuid:cfg.repoUuid,source:cfg.runUrl,reference:cfg.reference,suite:suiteHash,steps,at:new Date().toISOString()};
 if(binding)record.binding=binding;
 if(gate)record.protocol='incident-assertion-v1';
 const assessment=assessRun(cfg.feature,record);
 console.log(assessment);writeFileSync(outputPath,signEvidence(record,secret)+'\n');
 if(gate && assessment !== 'Candidate passed regression check')process.exitCode=2;
}finally{rmSync(root,{recursive:true,force:true});}
