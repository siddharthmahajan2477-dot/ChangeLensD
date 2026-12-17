import {test} from 'node:test';
import assert from 'node:assert/strict';
import {customerCloudEndpoint,inspectCustomerCloud,clusterHosts} from '../src/release/customer-cloud.js';
import {inspectHostedDeployment} from '../src/release/hosted-cloud.js';

const id='991dfa59-6a23-459f-86d6-67dfa2c6f1e3';
const tenant='a'.repeat(32);
const token='test-only-token';

test('customer endpoints require HTTPS DNS origins and reject arbitrary paths, IPs and URL credentials',()=>{
  for (const url of ['http://api.example.com','https://user:secret@api.example.com','https://127.0.0.1',
    'https://test.internal','https://k8s.example.com/unexpected','https://k8s.example.com?a=b']) {
    assert.equal(customerCloudEndpoint(url),null,url);
  }
  assert.equal(customerCloudEndpoint('https://compute.example.com/v2.1/'+tenant,true).origin,'https://compute.example.com');
});

test('all 15 Kubernetes choices share real apps/v1 evidence and reject stale generation',async()=>{
  assert.equal(Object.keys(clusterHosts).length,15);
  const config={endpoint:'https://cluster.example.com',namespace:'staging',workload:'checkout',container:'app',token};
  const deployment={kind:'Deployment',apiVersion:'apps/v1',metadata:{uid:id,namespace:'staging',name:'checkout',generation:3},
    spec:{replicas:2,template:{spec:{containers:[{name:'app',image:'registry.example.com/app:staging'}]}}},
    status:{observedGeneration:3,availableReplicas:1,updatedReplicas:1,replicas:2}};
  for (const provider of Object.keys(clusterHosts)) {
    const result=await inspectCustomerCloud({...config,provider},async(url,headers)=>{
      assert.equal(url,'https://cluster.example.com/apis/apps/v1/namespaces/staging/deployments/checkout');
      assert.equal(headers.Authorization,'Bearer '+token);
      return deployment;
    });
    assert.equal(result.status,'observed',provider);
    assert.match(result.scope,/1 available/);
    assert.equal(result.artifact,undefined);
  }
  deployment.status.observedGeneration=2;
  assert.equal((await inspectCustomerCloud({...config,provider:'openshift'},async()=>deployment)).status,'unavailable');
});

test('Nova reads the exact server and tenant and uses the Keystone token header',async()=>{
  const cfg={provider:'openstack',endpoint:'https://compute.example.com/v2.1',tenant,server:id,token};
  const server={id,tenant_id:tenant,status:'ACTIVE',image:{id}};
  const result=await inspectCustomerCloud(cfg,async(url,headers)=>{
    assert.equal(url,'https://compute.example.com/v2.1/servers/'+id);
    assert.equal(headers['X-Auth-Token'],token);
    return {server};
  });
  assert.equal(result.resourceId,id);
  assert.equal((await inspectCustomerCloud({...cfg,tenant:'b'.repeat(32)},async()=>({server}))).status,'unavailable');
});

test('Northflank retains stable and canary deployments independently of newest history',async()=>{
  const cfg={provider:'northflank',project:'checkout',service:'api',token};
  const result=await inspectHostedDeployment(cfg,async url=>{
    assert.equal(url,'https://api.northflank.com/v1/projects/checkout/services/api/deployments');
    return {data:{deployments:[{id:'dep-failed',active:false},{id:'dep-stable',active:true,releaseType:'stable'},
      {id:'dep-canary',active:true,releaseType:'canary'}]}};
  });
  assert.deepEqual(result.activeDeployments,[{id:'dep-stable',role:'stable'},{id:'dep-canary',role:'canary'}]);
});
