import test from 'node:test';
import assert from 'node:assert/strict';
import {criterionReceipt} from '../src/release/criterion-receipt.js';
import {readTaskEvidence} from '../src/backend/workflow-evidence.js';

test('bound result only verifies with the current CI signer, run and checklist', () => {
  const suite = 'a'.repeat(64);
  const check = {id:'1', reference:'cl-suite:' + suite};
  const checklist = {commentId:'123', target:{revision:'candidate', environment:'test'}};
  const release = {repoUuid:'repo', environment:'test', signer:'new', target:{commit:'candidate',runId:'run'}};
  const row = {
    protocol:'incident-assertion-v1', repoUuid:'repo', suite, signer:'new',
    binding:{snapshotId:'123',checkId:'1',runId:'run'},
    steps:[{result:'fail'}, {result:'pass'}, {result:'pass',commits:['candidate']}],
    result:'Candidate passed regression check'
  };
  const verdict = (record, partial = false) => criterionReceipt(check, checklist, release, {rows:[record],partial}).verdict;
  assert.equal(verdict(row), 'Verified');
  assert.equal(verdict({...row, signer:'old'}), 'Result not received');
  assert.equal(verdict({...row, signer:undefined}), 'Result not received');
  assert.equal(verdict({...row, binding:{...row.binding,runId:'other'}}), 'Result not received');
  assert.equal(verdict(row, true), 'Inconclusive');
  const view = (record, partial = false) =>
    criterionReceipt(check, checklist, release, {rows:[record],partial}, {includeProof:true});
  assert.deepEqual(view(row).proof, {steps:row.steps,binding:row.binding,suite});
  assert.equal(view(row, true).proof, undefined);
  assert.equal(view({...row, signer:'old'}).proof, undefined);
  assert.equal(criterionReceipt(check, checklist, release, {rows:[row]}).proof, undefined);
});

test('deployment tick requires the exact approved snapshot and pipeline run', async () => {
  const subject = {repoUuid:'repo',runId:'run',artifact:'artifact',commit:'candidate',environment:'test',issueKey:'TEST-1'};
  const request = {context:{extension:{issue:{key:'TEST-1'}}}};
  const release = {target:subject, artifact:{subject}, digest:'current', approval:{at:'now'}};
  let events = [
    {kind:'deployment',approval:'previous',subject,state:'deployed'},
    {kind:'deployment',approval:'current',subject:{...subject,runId:'other'},state:'deployed'}
  ];
  const operations = {
    getReleaseReadiness:async()=>release,
    getOwnerAcknowledgement:async()=>null,
    getIntakeReceipt:async()=>null,
    getIssueContext:async()=>null,
    jiraCrm:async()=>null,
    getConnectionSettings:async()=>null,
    getReleaseOutcomes:async()=>({rows:events})
  };
  const load = () => readTaskEvidence(request,operations,async()=>null);
  assert.deepEqual((await load()).tasks, []);
  events = [...events, {kind:'deployment',approval:'current',subject,state:'deployed',at:'now'}];
  assert.deepEqual((await load()).tasks.map(task=>[task.feature,task.complete]), [['Signed Deployment and Rollback Records',true]]);
});
