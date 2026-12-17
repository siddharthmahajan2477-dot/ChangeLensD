import { test } from 'node:test';
import assert from 'node:assert/strict';
import {inspectHostedDeployment} from '../src/release/hosted-cloud.js';

const token = 'synthetic-test-token';
const site = '4f6c71e2-1e90-4762-9fee-6cc4a0a9f2cf';
const id = '991dfa59-6a23-459f-86d6-67dfa2c6f1e3';
const commit = 'a'.repeat(40);
const read = (config,response) => inspectHostedDeployment({...config,token},async()=>response);

test('Render uses only a unique live deploy and restricts the outgoing request to its API', async () => {
  const config = {provider:'render',service:'srv-abcdefgh',token};
  const live = {deploy:{id:'dep-abcdefgh',status:'live',commit:{id:commit}}};
  const row = await inspectHostedDeployment(config,async(url,credential)=>{
    assert.equal(url,'https://api.render.com/v1/services/srv-abcdefgh/deploys?limit=20');
    assert.equal(credential,token);
    return [{deploy:{id:'dep-abcdefgi',status:'build_in_progress'}},live];
  });
  assert.equal(row.status,'observed');
  assert.equal(row.commit,commit);
  assert.equal(row.artifact,undefined);
  assert.equal((await read(config,[live,live])).status,'unavailable');
  assert.equal((await inspectHostedDeployment({...config,service:'//example.com'},async()=>assert.fail())).status,'unavailable');
});

test('Vercel requires a promoted production deploy from the mapped project and alias', async () => {
  const config={provider:'vercel',project:'prj_abcdefgh',team:'team_abcdefgh',hostname:'example.vercel.app'};
  const live={id:'dpl_abcdefgh',projectId:config.project,readyState:'READY',readySubstate:'PROMOTED',
    target:'production',alias:[config.hostname],gitSource:{sha:commit}};
  assert.equal((await read(config,live)).commit,commit);
  assert.equal((await read(config,{...live,readySubstate:'ROLLING'})).status,'unavailable');
  assert.equal((await read(config,{...live,alias:['other.vercel.app']})).status,'unavailable');
});

test('Netlify and DigitalOcean read the published or active pointer on the selected workload', async () => {
  const netlify={provider:'netlify',site};
  const published={id,site_id:site,state:'ready',published_at:'2026-12-15T12:00:00Z',commit_ref:commit};
  assert.equal((await read(netlify,{id:site,published_deploy:published})).deploymentId,id);
  assert.equal((await read(netlify,{id:site,published_deploy:{...published,site_id:id}})).status,'unavailable');
  const config={provider:'digitalocean',app:site};
  const active={id,phase:'ACTIVE'};
  const result=await read(config,{app:{id:site,active_deployment:active,in_progress_deployment:{id:site}}});
  assert.equal(result.deploymentId,id);
  assert.equal(result.commit,null);
  assert.equal((await read(config,{app:{id:site,active_deployment:null}})).status,'unavailable');
});

test('Cloudflare returns the active traffic split and rejects incomplete coverage', async () => {
  const config={provider:'cloudflare',account:'a'.repeat(32),script:'checkout'};
  const versions=[{version_id:site,percentage:75},{version_id:id,percentage:25}];
  const response={success:true,result:{deployments:[{id,versions}]}};
  assert.deepEqual((await read(config,response)).versions,[{id:site,percent:75},{id,percent:25}]);
  response.result.deployments[0].versions.pop();
  assert.equal((await read(config,response)).status,'unavailable');
});

test('Cloudflare Pages requires the successful canonical deployment and production alias', async () => {
  const config={provider:'cloudflare-pages',account:'a'.repeat(32),project:'checkout'};
  const canonical={id,environment:'production',latest_stage:{name:'deploy',status:'success'},
    aliases:['https://checkout.pages.dev']};
  const response={success:true,result:{name:'checkout',canonical_deployment:canonical,latest_deployment:{id:site}}};
  assert.equal((await read(config,response)).deploymentId,id);
  canonical.latest_stage.status='failure';
  assert.equal((await read(config,response)).status,'unavailable');
});

test('Heroku selects the current successful release for the exact app', async () => {
  const row={id,current:true,status:'succeeded',app:{id:site}};
  assert.equal((await read({provider:'heroku',app:site},[row])).deploymentId,id);
  assert.equal((await read({provider:'heroku',app:site},[{...row,status:'pending'}])).status,'unavailable');
});

test('Railway sends a read-only query with the environment-scoped project token and displays the returned status', async () => {
  const config={provider:'railway',service:id,providerEnvironment:site,token};
  const response={data:{projectToken:{environmentId:site},serviceInstance:{latestDeployment:{id,status:'FAILED'}}}};
  const result=await inspectHostedDeployment(config,async(url,_,request)=>{
    assert.equal(url,'https://backboard.railway.com/graphql/v2');
    assert.equal(request.headers['Project-Access-Token'],token);
    assert.equal(JSON.parse(request.body).variables.environmentId,site);
    return response;
  });
  assert.equal(result.scope,'Latest Railway deployment status: FAILED');
  response.errors=[{message:'permission denied'}];
  assert.equal((await read(config,response)).status,'unavailable');
});

test('Fly returns observed digests for started machines only', async () => {
  const cfg={provider:'fly',app:'checkout'};
  const digest='sha256:'+'c'.repeat(64);
  const row={id,state:'started',image_ref:{digest}};
  assert.deepEqual((await read(cfg,[row,{id:site,state:'stopped'}])).machines,[{id,digest}]);
  assert.equal((await read(cfg,[{...row,image_ref:{}}])).status,'unavailable');
});
