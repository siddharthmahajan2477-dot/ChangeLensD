import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cloudProviders,cloudConnectionInput,cloudConnectionStatus} from '../src/release/cloud-connection.js';
import {needsToken} from '../src/navigation/action-kind.js';

const aws = {provider:'aws',environment:'staging',config:{
  region:'us-east-1',account:'123456789012',cluster:'checkout',service:'api',container:'app',
  accessKeyId:'FAKEABCDEFGHIJKLMNOP',secretAccessKey:'fake-secret'
}};

test('every catalog platform has a setup form and cluster entries identify their API', () => {
  assert.equal(Object.keys(cloudProviders).length,46);
  assert.match(cloudProviders.akamai.label,/Kubernetes API/);
  assert.equal(cloudProviders.openstack.fields.server,'Server UUID');
  assert.equal(cloudConnectionInput({...aws,provider:'unknown'}),null);
});

test('browser setup accepts exact provider fields and rejects alternate targets or server settings', () => {
  assert.equal(cloudConnectionInput(aws).service,'api');
  assert.equal(cloudConnectionInput({...aws,environment:'../staging'}),null);
  assert.equal(cloudConnectionInput({...aws,config:{...aws.config,projectId:'123'}}),null);
  assert.equal(cloudConnectionInput({...aws,config:{...aws.config,secretAccessKey:''}}),null);
  assert.equal(cloudConnectionInput({...aws,config:{...aws.config,secretAccessKey:'A'.repeat(4097)}}),null);
});

test('the connection list exposes workload metadata without credentials and changes require a guarded request', () => {
  const row = cloudConnectionInput(aws);
  assert.deepEqual(cloudConnectionStatus({...row,checkedAt:'2026-12-15T12:00:00Z'}),{
    provider:'aws',environment:'staging',resource:'api',checkedAt:'2026-12-15T12:00:00Z'
  });
  assert.equal(needsToken('manageCloudConnection',{action:'save'}),true);
  assert.equal(needsToken('manageCloudConnection',{action:'disconnect'}),true);
});
