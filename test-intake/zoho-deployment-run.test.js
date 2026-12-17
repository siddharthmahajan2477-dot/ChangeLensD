import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {validateAppSailRun,matchesAppSailRun,appSailLatestDecision} from '../src/release/zoho-deployment-run.js';
import {signEvidence,verifyEvidence} from '../src/release/signed-evidence.js';

const now=Date.parse('2026-12-15T10:00:00Z');
const payload={kind:'appsail-cli-run',stage:'Development',installationId:'12345678-1234-1234-1234-123456789abc',
  projectId:'10202',issueKey:'CLTEST-7',environment:'staging',zohoOrg:'111',zohoProject:'222',zohoService:'333',
  serviceName:'checkout',dataCenter:'in',runId:'ci-28-attempt-1',commit:'a'.repeat(40),at:new Date(now).toISOString()};
const event=exitCode=>validateAppSailRun({...payload,exitCode},now);

test('AppSail status derives from the signed terminal command code and rejects production, malformed, and stale reports',()=>{
  assert.equal(event(0).status,'succeeded');
  assert.equal(event(1).status,'failed');
  assert.equal(validateAppSailRun({...payload,exitCode:1,status:'succeeded'},now).status,'failed');
  assert.throws(()=>validateAppSailRun({...payload,stage:'Production',exitCode:0},now));
  assert.throws(()=>event(null));
  assert.throws(()=>validateAppSailRun({...payload,at:'2025-12-15T10:00:00Z',exitCode:0},now));
});

test('Ed25519 receipts verify only against their configured key; binding requires the exact service and saved connection version',()=>{
  const pair=generateKeyPairSync('ed25519');
  const other=generateKeyPairSync('ed25519');
  const privateKey=pair.privateKey.export({format:'der',type:'pkcs8'}).toString('base64url');
  const publicKey=pair.publicKey.export({format:'der',type:'spki'}).toString('base64url');
  const token=signEvidence(event(1),privateKey);
  const verified=validateAppSailRun(verifyEvidence(token,publicKey),now);
  const connection={provider:'zoho-appsail',environment:'staging',zohoEnvironment:'Development',
    zohoOrg:'111',zohoProject:'222',zohoService:'333',zohoDataCenter:'IN',checkedAt:'verified-1'};
  const binding={publicKey,connectionVersion:'verified-1',serviceName:'checkout'};
  assert.equal(verified.status,'failed');
  assert.equal(matchesAppSailRun(verified,connection,binding),true);
  assert.equal(matchesAppSailRun(verified,{...connection,zohoService:'444'},binding),false);
  assert.equal(matchesAppSailRun(verified,{...connection,checkedAt:'verified-2'},binding),false);
  assert.equal(matchesAppSailRun(verified,connection,{...binding,serviceName:'payments'}),false);
  assert.throws(()=>verifyEvidence(token,other.publicKey.export({format:'der',type:'spki'}).toString('base64url')));
});

test('latest result ordering preserves failures and rejects conflicting retries',()=>{
  const passed=event(0);
  const failed=event(1);
  assert.equal(appSailLatestDecision(null,failed),'store');
  assert.equal(appSailLatestDecision(failed,failed),'duplicate');
  assert.equal(appSailLatestDecision(failed,passed),'reject');
  const later={...failed,runId:'ci-29-attempt-1',at:new Date(now+1000).toISOString()};
  assert.equal(appSailLatestDecision(later,passed),'older');
  assert.equal(appSailLatestDecision(passed,later),'store');
});
