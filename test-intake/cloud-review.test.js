import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeDeploymentRecords, manualCloudObservation } from '../src/release/cloud-review.js';
import { cloudRunTarget, inspectCloudRun } from '../src/release/cloud-run.js';

const digest = 'sha256:' + 'a'.repeat(64);
const restored = 'sha256:' + 'b'.repeat(64);
const staging = { kind:'deployment', approval:'x', eventId:'deploy-result', deploymentId:'deploy-1',
  state:'deployed', at:'2026-12-15T12:00:00Z', subject:{environment:'staging',artifact:digest} };
const rollback = { ...staging, eventId:'rollback-1', state:'rolled-back', restored:{artifact:restored}, at:'2026-12-15T12:05:00Z' };

test('cloud verification is bound to the latest complete receipt in the chosen environment', () => {
  const production = { ...staging, subject:{...staging.subject,environment:'production'} };
  const before = summarizeDeploymentRecords({rows:[production,staging],partial:false},'staging');
  const after = summarizeDeploymentRecords({rows:[production,rollback,staging],partial:false},'staging');
  assert.equal(before.verification.artifact,digest);
  assert.equal(after.verification.artifact,restored);
  assert.notEqual(after.verification.receipt,before.verification.receipt);
  assert.throws(()=>manualCloudObservation({receipt:before.verification.receipt,digest,revision:'revision-1'},after.verification),/changed/);
  assert.equal(manualCloudObservation({receipt:after.verification.receipt,digest,revision:'revision-1'},after.verification).status,'mismatch');
  assert.equal(manualCloudObservation({receipt:after.verification.receipt,digest:restored,revision:'revision-0'},after.verification).status,'match');
  assert.equal(summarizeDeploymentRecords({rows:[staging],partial:true},'staging').verification,null);
  assert.equal(summarizeDeploymentRecords({rows:[{...rollback,restored:null},staging],partial:false},'staging').verification,null);
});

test('Cloud Run compares all observed traffic and fails closed for unknown images and bad mappings', async () => {
  const config = {project:'pilot-1',region:'us-central1',service:'checkout'};
  const path = cloudRunTarget(config);
  const image = (revision, artifact) => ({name:path+'/revisions/'+revision,containers:[{image:'example/image@'+artifact}]});
  const result = async (targets, second=image('r2',restored)) => inspectCloudRun(async name => ({
    [path]:{name:path,trafficStatuses:targets}, [path+'/revisions/r1']:image('r1',digest), [path+'/revisions/r2']:second
  })[name],config,digest);
  const traffic = [{revision:'r1',percent:75},{revision:path+'/revisions/r2',percent:25}];
  assert.equal((await result([{revision:'r1',percent:100}])).status,'match');
  assert.equal((await result([{revision:'r2',percent:100}])).status,'mismatch');
  assert.equal((await result(traffic)).status,'mixed traffic');
  assert.equal((await result([{revision:'r1',percent:99}])).status,'unavailable');
  assert.equal((await result(traffic,{name:path+'/revisions/r2',containers:[{image:'example/image:latest'}]})).status,'unavailable');
  assert.equal(cloudRunTarget({...config,service:'../private'}),null);
});
