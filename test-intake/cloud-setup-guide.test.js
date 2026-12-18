import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchingCloudProviders,cloudFieldHelp} from '../src/navigation/cloud-setup-guide.js';
import {cloudProviders} from '../src/release/cloud-connection.js';

test('search matches provider aliases and distinguishes native instances from Kubernetes',()=>{
  assert.equal(matchingCloudProviders('').length,Object.keys(cloudProviders).length);
  assert.deepEqual(matchingCloudProviders('oracle compute').map(([id])=>id),['native-oracle']);
  assert.deepEqual(matchingCloudProviders('oracle kubernetes').map(([id])=>id),['oracle']);
  assert.deepEqual(matchingCloudProviders('nonexistent provider'),[]);
});

test('fields explain where to find identifiers and distinguish read credentials from public endpoints',()=>{
  assert.match(cloudFieldHelp('endpoint','API endpoint',false),/API server or Nova Compute endpoint/);
  assert.match(cloudFieldHelp('server','Server UUID',false),/UUID from the resource details/);
  assert.match(cloudFieldHelp('privateKey','Signing key',true),/BEGIN and END/);
  assert.match(cloudFieldHelp('token','API token',true),/read-only/);
});
