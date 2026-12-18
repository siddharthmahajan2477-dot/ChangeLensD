import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedRunning, passportComparison, cloudDiagnostic, cloudHealthResult, healthEndpoint, rollbackTimeline } from '../src/release/cloud-verification.js';
import { appServiceTarget, inspectAppService, inspectFirebaseHosting, inspectLambdaAlias, lambdaAliasTarget } from '../src/release/cloud-targets.js';

test('health checks use public HTTPS paths and classify the actual HTTP result',()=>{
  assert.deepEqual(healthEndpoint('https://app.example.com/health'),{origin:'https://app.example.com',url:'https://app.example.com/health'});
  for(const input of ['https://./health','https://127.0.0.1/health','http://app.example.com/health','https://app.example.com/','https://app.example.com/health?token=x','https://user@app.example.com/health']) assert.equal(healthEndpoint(input),null);
  assert.equal(cloudHealthResult(204).state,'healthy');
  assert.equal(cloudHealthResult(302).state,'unhealthy');
  assert.equal(cloudHealthResult(503).state,'unhealthy');
  assert.equal(cloudHealthResult(undefined).state,'unavailable');
  assert.equal(cloudDiagnostic(403).reason,'access-denied');
});

test('approved comparison uses the approval digest even when live matched a different receipt',()=>{
  const a='sha256:'+'a'.repeat(64),b='sha256:'+'b'.repeat(64);
  const live={status:'match',expected:b,rows:[{artifact:b}]};
  assert.equal(approvedRunning({artifact:a},live).status,'Mismatch');
  assert.equal(approvedRunning({artifact:a},{...live,rows:[{artifact:a},{artifact:b}]}).status,'Mixed running artifacts');
  assert.equal(approvedRunning({artifact:a},{...live,rows:[{artifact:a},{}]}).status,'Comparison unavailable');
});

test('rollback dispatch and signed restore remain separate stages',()=>{
  const at='2026-12-15T01:00:00.000Z';
  const request={requestedAt:at,approvedAt:at,dispatchAt:at,dispatchStatus:'dispatched',status:'dispatched'};
  assert.deepEqual(rollbackTimeline(request).map(step=>step.stage),['Requested','Approved','CI accepted dispatch','Awaiting signed restore result']);
  assert.equal(rollbackTimeline({...request,receiptAt:at}).at(-1).stage,'Restore verified by signed receipt');
});

test('Firebase shows the current live release with its site-bound version',async()=>{
  const site='my-site';
  const channel='sites/my-site/channels/live';
  const release={name:'sites/my-site/releases/abc',type:'DEPLOY',version:{name:'sites/my-site/versions/def'}};
  const read=async path=>{assert.equal(path,channel);return {name:channel,release};};
  assert.match((await inspectFirebaseHosting(read,{site})).deploymentId,/versions\/def$/);
});

test('Lambda reports both routed versions for the exact alias',async()=>{
  const config={region:'us-east-1',account:'123456789012',service:'worker',alias:'prod'};
  const target=lambdaAliasTarget(config);
  const data={AliasArn:target.arn,Name:'prod',FunctionVersion:'10',RoutingConfig:{AdditionalVersionWeights:{'11':0.1}}};
  const result=await inspectLambdaAlias(async path=>{assert.equal(path,'/2015-03-31/functions/worker/aliases/prod');return data;},config,target);
  assert.deepEqual(result.versions,[{id:'10',percent:90},{id:'11',percent:10}]);
  assert.equal((await inspectLambdaAlias(async()=>({...data,AliasArn:'wrong'}),config,target)).status,'unavailable');
});

test('Azure uses an active App Service record only when the collection is complete',async()=>{
  const target=appServiceTarget({subscription:'12345678-abcd-abcd-abcd-123456789012',resourceGroup:'rg',app:'demo'});
  const value=[{id:target+'/deployments/abc',properties:{active:true}}];
  assert.equal((await inspectAppService(async(path,version)=>{assert.equal(path,target+'/deployments');assert.equal(version,'2025-03-01');return {value};},target)).deploymentId,'abc');
  assert.equal((await inspectAppService(async()=>({value,nextLink:'more'}),target)).deploymentId,undefined);
});

test('Passport display never uses a provider deployment ID or commit as a digest', () => {
  const digest = 'sha256:' + 'a'.repeat(64);
  const approved = { artifact:digest, at:'2026-01-01T12:00:00Z' };
  assert.deepEqual(passportComparison(approved, { status:'observed', deploymentId:'deployment', commit:'commit' }), {
    approval:approved.at, approved:digest, observed:'Unavailable', status:'Comparison unavailable',
    reason:'The provider did not return an immutable running artifact digest.'
  });
  assert.equal(passportComparison(approved, {status:'match',rows:[{artifact:digest}]}).status, 'Match');
  assert.equal(passportComparison(approved, {status:'mismatch',rows:[{artifact:'sha256:'+'b'.repeat(64)}]}).status, 'Mismatch');
});
