import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectAppSail} from '../src/release/zoho-appsail.js';
import {cloudConnectionInput,cloudConnectionStatus} from '../src/release/cloud-connection.js';

const config={
  provider:'zoho-appsail',zohoDataCenter:'IN',zohoEnvironment:'Development',zohoOrg:'123',
  zohoProject:'456',zohoService:'789',clientId:'synthetic-client',clientSecret:'synthetic-secret',refreshToken:'synthetic-refresh'
};
const service={id:'789',project_details:{id:'456'},status:false};

test('AppSail refreshes OAuth in the selected data center, then reads the matching service with the scoped headers',async()=>{
  const requests=[];
  const output=await inspectAppSail(config,async(url,request)=>{
    requests.push(url);
    if(requests.length===1){
      assert.equal(url,'https://accounts.zoho.in/oauth/v2/token');
      assert.equal(request.method,'POST');
      const form=new URLSearchParams(request.body);
      assert.equal(form.get('refresh_token'),'synthetic-refresh');
      return {access_token:'synthetic-access',api_domain:'https://example.invalid'};
    }
    assert.equal(url,'https://api.catalyst.zoho.in/baas/v1/project/456/appsail');
    assert.equal(request.method,'GET');
    assert.equal(request.headers['CATALYST-ORG'],'123');
    assert.equal(request.headers['X-CATALYST-Environment'],'Development');
    assert.equal(request.headers.Authorization,'Bearer synthetic-access');
    return {data:[service]};
  });
  assert.equal(output.status,'observed');
  assert.equal(output.resourceId,'789');
  assert.match(output.scope,/flag: false/);
  assert.equal(output.deploymentId,undefined);
  assert.ok(!JSON.stringify(output).includes('synthetic'));
  assert.equal(requests.length,2);
});

test('AppSail rejects unbound, duplicate and unexpected responses without treating them as deployment evidence',async()=>{
  for(const data of [[{...service,project_details:{id:'999'}}],[service,service],[{...service,status:'deployed'}]]) {
    const result=await inspectAppSail(config,async(url)=>url.includes('/oauth/')?{access_token:'synthetic-access'}:{data});
    assert.equal(result.status,'unavailable');
  }
  assert.equal((await inspectAppSail({...config,zohoDataCenter:'example.invalid'},async()=>assert.fail())).status,'unavailable');
  assert.equal((await inspectAppSail(config,async()=>({error:'invalid_grant'}))).accessDenied,true);
});

test('Connect Cloud accepts Zoho setup and returns only the saved service identifier to Jira',()=>{
  const {provider,...fields}=config;
  const saved=cloudConnectionInput({provider,environment:'staging',config:fields});
  assert.ok(saved);
  assert.deepEqual(cloudConnectionStatus(saved),{provider,environment:'staging',resource:'789',checkedAt:undefined});
});
