import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectEcs, inspectAzure, azureTarget } from '../src/release/cloud-native.js';
import { validateRecoveryReceipt } from '../src/release/recovery-receipt.js';
import { canApproveCloudRollback, rollbackCandidate, rollbackStatus } from '../src/release/cloud-rollback.js';
import { summarizeDeploymentRecords } from '../src/release/cloud-review.js';
import { deploymentGraph } from '../src/navigation/cloud-activity.js';
import { needsToken } from '../src/navigation/action-kind.js';

const approved = 'sha256:' + 'a'.repeat(64);
const older = 'sha256:' + 'b'.repeat(64);
const stamp = '2026-12-15T12:00:00Z';
const deployed = (id, artifact, at) => ({
  kind:'deployment', state:'deployed', approval:'c'.repeat(64), eventId:id, deploymentId:id, at,
  subject:{environment:'staging', artifact, commit:(artifact === approved ? 'd':'e').repeat(40)}
});
const current = deployed('latest',approved,stamp);
const previous = deployed('prior',older,'2026-12-07T12:00:00Z');

test('ECS verifies observed task digests and refuses partial inventory', async () => {
  const config = { region:'us-east-1',account:'123456789012',cluster:'stage',service:'checkout',container:'web' };
  const serviceArn = 'arn:aws:ecs:us-east-1:123456789012:service/stage/checkout';
  const task = (taskArn, imageDigest) => ({taskArn,group:'service:checkout',lastStatus:'RUNNING',taskDefinitionArn:'defs/checkout:1',
    containers:[{name:'web',lastStatus:'RUNNING',imageDigest}]});
  const response = {
    DescribeServices:{services:[{serviceArn,status:'ACTIVE',runningCount:2}]},
    ListTasks:{taskArns:['one','two']},
    DescribeTasks:{tasks:[task('one',approved),task('two',older)]}
  };
  const read = name => Promise.resolve(response[name]);
  const result = await inspectEcs(read,config,approved);
  assert.equal(result.status,'mixed');
  assert.equal(result.scope,'Running tasks');
  response.ListTasks.nextToken='partial';
  assert.equal((await inspectEcs(read,config,approved)).status,'unavailable');
});

test('Azure reads positive traffic weights and rejects mutable tags and incomplete revisions', async () => {
  const config = { subscription:'12345678-1234-1234-1234-123456789abc',resourceGroup:'Stage',app:'checkout',container:'web' };
  const path=azureTarget(config);
  const revision=(name,trafficWeight,image) => ({name,id:path+'/revisions/'+name,properties:{
    active:true,provisioningState:'Provisioned',trafficWeight,template:{containers:[{name:'web',image}]}
  }});
  const routes = {
    [path]:{id:path,properties:{provisioningState:'Succeeded',configuration:{ingress:{}}}},
    [path+'/revisions']:{value:[revision('checkout-a',75,'image@'+approved),revision('checkout-b',25,'image@'+older)]}
  };
  const get = path=>Promise.resolve(routes[path]);
  assert.equal((await inspectAzure(get,config,approved)).status,'mixed');
  routes[path+'/revisions'].value[1].properties.template.containers[0].image='image:stable';
  assert.equal((await inspectAzure(get,config,approved)).status,'unavailable');
  assert.equal(azureTarget({...config,app:'../admin'}),null);
});

test('backup and restore evidence carries the tenant, resource, point and actual terminal status', () => {
  const recovery={kind:'recovery',operation:'restore',status:'succeeded',provider:'azure',
    installationId:'12345678-1234-1234-1234-123456789abc',projectId:'101',issueKey:'CLTEST-7',
    environment:'staging',resource:'checkout-db',recoveryPoint:'backup-1',eventId:'restore-1',at:stamp};
  assert.equal(validateRecoveryReceipt(recovery,Date.parse(stamp)).recoveryPoint,'backup-1');
  assert.throws(()=>validateRecoveryReceipt({...recovery,status:'started'},Date.parse(stamp)));
  assert.throws(()=>validateRecoveryReceipt({...recovery,source:'https://example.test/?secret=x'},Date.parse(stamp)));
  assert.throws(()=>validateRecoveryReceipt({...recovery,at:'2026-11-01T12:00:00Z'},Date.parse(stamp)));
});

test('rollback requires an eligible predecessor and a correlated signed receipt before verification', () => {
  const report = summarizeDeploymentRecords({rows:[current,previous],partial:false},'staging');
  const target = rollbackCandidate(report);
  assert.equal(target.artifact,older);
  assert.equal(rollbackCandidate({...report,partial:true}),null);
  const draft={id:'a',status:'requested',target,workflow:'configured',requester:'requester'};
  const action={request:draft,requestId:'a',actor:'approver',approvers:['approver','requester'],target,workflow:'configured'};
  assert.equal(canApproveCloudRollback(action),true);
  assert.equal(canApproveCloudRollback({...action,actor:'requester'}),false);
  assert.equal(canApproveCloudRollback({...action,actor:'outsider'}),false);
  assert.equal(canApproveCloudRollback({...action,workflow:'changed'}),false);
  assert.equal(canApproveCloudRollback({...action,target:{...target,artifact:approved}}),false);
  const request={...draft,status:'dispatched',approvedAt:stamp};
  const receipt={...current,state:'rolled-back',rollbackRequestId:'a',restored:{artifact:older,commit:previous.subject.commit},at:'2026-12-15T12:01:00Z'};
  assert.equal(rollbackStatus(request,{records:[receipt]}).status,'verified');
  assert.equal(rollbackStatus(request,{records:[{...receipt,rollbackRequestId:'other'}]}).status,'dispatched');
  assert.equal(rollbackStatus(request,{records:[{...receipt,restored:{artifact:older,commit:current.subject.commit}}]}).status,'dispatched');
  for(const action of ['requestCloudRollback','approveCloudRollback','cancelCloudRollback']) assert.equal(needsToken(action),true);
});

test('cloud graph filters dates and distinguishes zero from unavailable coverage', () => {
  const data={records:[current,previous],issueKey:'CLTEST-7',environment:'staging',checkedAt:stamp,partial:true};
  const week=deploymentGraph(data,'week');
  assert.equal(week.series.length,7);
  assert.equal(week.series[0].count,null);
  assert.equal(week.series.at(-1).count,1);
  assert.match(week.totals,/^1 deployed/);
  assert.equal(deploymentGraph({...data,partial:false},'month').series[0].count,0);
  assert.equal(deploymentGraph(data,'year').series.length,365);
  assert.equal(deploymentGraph(data,'since').series[0].date,'2026-12-07');
  assert.equal(deploymentGraph({...data,records:[]},'since'),null);
});
