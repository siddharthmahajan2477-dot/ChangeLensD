import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connectionRows,connectionCheck,diagramConnection,connectionAction,verificationAge} from '../src/navigation/connection-status.js';

test('settings alone do not mark integrations connected; authorization and verified cloud saves do',()=>{
  const current=connectionRows({github:true,llm:true,bitbucketAuthorized:true},[
    {provider:'native-hetzner',environment:'staging',checkedAt:'2026-12-15T12:00:00Z'}
  ], new Map());
  assert.equal(current.find(row=>row.name==='GitHub Actions').connected,false);
  assert.equal(current.find(row=>row.name==='Forge LLM').connected,false);
  assert.equal(current.find(row=>row.name==='Bitbucket Cloud').connected,true);
  assert.equal(current.find(row=>row.name==='Hetzner Cloud · staging').connected,true);
});

test('failed live checks override earlier saved evidence and Jira MCP reads do not confirm client consent',()=>{
  const failed=connectionCheck('manageCloudConnection',{action:'test',environment:'staging'},{ok:false});
  const current=connectionRows({},[{provider:'aws',environment:'staging',checkedAt:'2026-12-15T12:00:00Z'}],new Map(failed));
  assert.equal(current.find(row=>row.name==='AWS ECS · staging').connected,false);
  assert.deepEqual(connectionCheck('verifyConnectionIssue',{provider:'Atlassian MCP'},{connectionVerified:true}),[]);
  assert.deepEqual(connectionCheck('checkReleaseConnection',null,{status:'connected',provider:'github'}),[['GitHub Actions','Connected']]);
});

test('diagram cards use shared integration status and aggregate verified cloud environments',()=>{
  const checks=new Map([['Confluence','Connected'],['cloud:prod','Access not verified']]);
  const rows=connectionRows({},[
    {provider:'aws',environment:'prod',checkedAt:'2026-12-15T12:00:00Z'},
    {provider:'azure',environment:'staging',checkedAt:'2026-12-15T12:00:00Z'}
  ],checks);
  assert.equal(diagramConnection('Confluence Page Reader',rows).connected,true);
  assert.equal(diagramConnection('Atlassian MCP Tools',rows).connected,false);
  assert.equal(diagramConnection('Environment and deployed-build lookup',rows).status,'1 verified cloud connection(s)');
  assert.equal(diagramConnection('Personal Deadline Reminders',rows),null);
});

test('connection row actions go to the exact environment or appropriate setup',()=>{
  assert.deepEqual(connectionAction({kind:'cloud',environment:'prod',name:'AWS ECS · prod'}),{
    target:'cloud',environment:'prod',label:'Open saved connection'
  });
  assert.equal(connectionAction({name:'Atlassian MCP'}).target,'ai');
  assert.equal(connectionAction({name:'GitHub Actions'}).target,'GitHub Actions');
  assert.equal(connectionAction({name:'Bitbucket Cloud',connected:false}).label,'Sign in or check access');
});

test('connection details report verification age and explicit provider denial',()=>{
  assert.equal(verificationAge('2026-12-15T12:00:00Z',Date.parse('2026-12-15T12:02:00Z')),'Verified 2 min ago');
  assert.deepEqual(connectionCheck('manageCloudConnection',{action:'test',environment:'prod'},{ok:false,reason:'access-denied'}),
    [['cloud:prod','Access denied']]);
  assert.equal(connectionRows({github:false},[],new Map()).find(row=>row.name==='GitHub Actions').status,'Setup needed');
});

test('credential saves turn only their verified provider green', () => {
  assert.deepEqual(connectionCheck('saveGitHubCredential', {}, { status: 'connected' }), [['GitHub Actions', 'Connected']]);
  assert.deepEqual(connectionCheck('savePactCredential', {}, { status: 'connected' }), [['Pact', 'Connected']]);
  assert.deepEqual(connectionCheck('savePactCredential', {}, { status: 'unavailable' }), []);
  assert.deepEqual(connectionCheck('getArgoConnectionSetup', {}, { url: 'https://example.test/hook' }), []);
});
