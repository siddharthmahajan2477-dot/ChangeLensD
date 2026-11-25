import test from 'node:test';
import assert from 'node:assert/strict';
import { processCreatedIssue, validateConfig } from '../src/mail-intake/core.js';
const event = {eventType:'avi:jira:created:issue',issue:{id:'123'},selfGenerated:false};
const issue = {id:'123',fields:{project:{id:'42'},issuetype:{id:'10001'}}};
const enabled = {enabled:true,scope:'all-created-in-project',issueTypeIds:['10001']};
function adapter(config=enabled) {
  let receipt=null, writes=0;
  return {api:{readIssue:async()=>issue,readConfig:async()=>config,readReceipt:async()=>receipt,putReceipt:async(_id,r)=>{receipt=r;writes++;}}, get writes(){return writes}, set receipt(value){receipt=value}, get receipt(){return receipt}};
}
test('project opt-in records only existing Jira issue, replay does not make another write',async()=>{
 const a=adapter(); assert.equal((await processCreatedIssue(event,a.api)).status,'recorded'); assert.equal(a.receipt.issueId,'123'); assert.equal(a.receipt.origin,'unknown');
 assert.equal((await processCreatedIssue(event,a.api)).status,'already-recorded');assert.equal(a.writes,1);
});
test('no settings, disabled, wrong type and self-generated events fail closed',async()=>{
 for (const config of [null,{...enabled,enabled:false},{...enabled,issueTypeIds:['10002']}]) {const a=adapter(config);assert.equal((await processCreatedIssue(event,a.api)).status,'ignored');assert.equal(a.writes,0);}
 const a=adapter();assert.equal((await processCreatedIssue({...event,selfGenerated:true},a.api)).status,'ignored');assert.equal(a.writes,0);
});
test('unavailable issue identity and existing conflicting receipt cannot silently pass',async()=>{
 const a=adapter();a.receipt={state:'unrelated'};assert.equal((await processCreatedIssue(event,a.api)).status,'conflict');assert.equal(a.writes,0);
 const b=adapter();b.api.readIssue=async()=>({id:'999',fields:issue.fields});await assert.rejects(processCreatedIssue(event,b.api),/unavailable/);
});
test('write failure propagates; a later replay can record a receipt',async()=>{
 const a=adapter();const original=a.api.putReceipt;let count=0;a.api.putReceipt=async(...args)=>{if(!count++)throw new Error('temporary');return original(...args)};
 await assert.rejects(processCreatedIssue(event,a.api),/temporary/);assert.equal((await processCreatedIssue(event,a.api)).status,'recorded');
});
test('configuration requires explicit acknowledgement and valid numeric issue type IDs',()=>{
 assert.throws(()=>validateConfig({enabled:true,issueTypeIds:['10001']}));assert.throws(()=>validateConfig({...enabled,issueTypeIds:['x']}));assert.deepEqual(validateConfig({...enabled,issueTypeIds:['10001','10001']}).issueTypeIds,['10001']);
});

test('lookup permission failure prevents configuration checks and writes', async () => {
  const a=adapter();let configReads=0;a.api.readIssue=async()=>{throw new Error('access denied')};a.api.readConfig=async()=>{configReads++;return enabled};
  await assert.rejects(processCreatedIssue(event,a.api),/access denied/);assert.equal(configReads,0);assert.equal(a.writes,0);
});

test('stable idempotence tolerates receipt property key reordering', async () => {
  const a=adapter();a.receipt={origin:'unknown',issueId:'123',schemaVersion:1,projectId:'42',state:'needs-review',kind:'jira-created-issue'};
  assert.equal((await processCreatedIssue(event,a.api)).status,'already-recorded');assert.equal(a.writes,0);
});
