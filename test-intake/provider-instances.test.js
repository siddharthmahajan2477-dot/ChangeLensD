import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,generateKeyPairSync,verify} from 'node:crypto';
import {inspectNativeInstance} from '../src/release/provider-instances.js';
import {nativeInstanceFields} from '../src/release/provider-instance-fields.js';
import {cloudConnectionInput} from '../src/release/cloud-connection.js';

const id='991dfa59-6a23-459f-86d6-67dfa2c6f1e3';
const second='4f6c71e2-1e90-4762-9fee-6cc4a0a9f2cf';
const token='synthetic-test-token';
const accessKeyId='SYNTHETICKEY';
const secretAccessKey='synthetic-signing-secret';
const keys={accessKeyId,secretAccessKey};

const bearerCases=[
  ['akamai',{server:'123'},'api.linode.com','/v4/linode/instances/123',{id:123,status:'running',image:'linode/ubuntu24.04'}],
  ['hetzner',{server:'123'},'api.hetzner.cloud','/v1/servers/123',{server:{id:123,status:'running',image:{id:345}}}],
  ['vultr',{server:id},'api.vultr.com','/v2/instances/'+id,{instance:{id,status:'active'}}],
  ['upcloud',{server:id},'api.upcloud.com','/1.3/server/'+id,{server:{uuid:id,state:'started'}}],
  ['scaleway',{zone:'fr-par-1',server:id},'api.scaleway.com','/instance/v1/zones/fr-par-1/servers/'+id,{server:{id,state:'running',image:{id:second}}}],
  ['ionos',{datacenter:second,server:id},'api.ionos.com','/cloudapi/v6/datacenters/'+second+'/servers/'+id,{id,type:'server',properties:{vmState:'RUNNING'}}],
  ['ovh',{project:'a'.repeat(32),server:id},'api.eu.ovhcloud.com','/1.0/cloud/project/'+'a'.repeat(32)+'/instance/'+id,{id,status:'ACTIVE'}],
  ['stackit',{project:second,region:'eu01',server:id},'iaas.api.stackit.cloud','/v2/projects/'+second+'/regions/eu01/servers/'+id,{id,status:'ACTIVE'}]
];

for(const [name,fields,host,path,body] of bearerCases) {
  test(name+' uses its own API and reads only the mapped instance',async()=>{
    const provider='native-'+name;
    const config=cloudConnectionInput({provider,environment:'staging',config:{...fields,token}});
    const result=await inspectNativeInstance(config,async(url,request)=>{
      assert.equal(url,'https://'+host+path);
      assert.equal(request.method,'GET');
      if(name==='scaleway') assert.equal(request.headers['X-Auth-Token'],token);
      else assert.equal(request.headers.Authorization,'Bearer '+token);
      return body;
    });
    assert.equal(result.resourceId,fields.server);
    assert.equal(result.status,'observed');
    assert.equal(JSON.stringify(result).includes(token),false);
    assert.equal((await inspectNativeInstance(config,async()=>({error:'denied'}))).status,'unavailable');
  });
}

test('IBM exchanges the API key at IAM and uses the resulting bearer on VPC only',async()=>{
  const config={provider:'native-ibm',server:'0717-'+id,region:'us-south',token};
  const calls=[];
  const result=await inspectNativeInstance(config,async(url,request)=>{
    calls.push(url);
    if(calls.length===1){
      assert.equal(url,'https://iam.cloud.ibm.com/identity/token');
      assert.equal(new URLSearchParams(request.body).get('apikey'),token);
      return {access_token:'mock-iam-access-token'};
    }
    assert.equal(new URL(url).hostname,'us-south.iaas.cloud.ibm.com');
    assert.equal(request.headers.Authorization,'Bearer mock-iam-access-token');
    return {id:config.server,status:'running'};
  });
  assert.equal(calls.length,2);
  assert.equal(result.resourceId,config.server);
});

test('OCI signs the exact GET route, host and date with its configured RSA key',async()=>{
  const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
  const config={provider:'native-oracle',region:'us-phoenix-1',server:'ocid1.instance.oc1.phx.abc123',
    tenant:'ocid1.tenancy.oc1..abc123',user:'ocid1.user.oc1..abc456',fingerprint:'1a:'.repeat(15)+'1a',
    privateKey:rsa.privateKey.export({format:'pem',type:'pkcs8'})};
  const result=await inspectNativeInstance(config,async(url,request)=>{
    const target=new URL(url);
    const message=['(request-target): get '+target.pathname,'host: '+target.host,'date: '+request.headers.Date].join('\n');
    const signature=/signature="([^"]+)"/.exec(request.headers.Authorization)?.[1];
    assert.equal(verify('RSA-SHA256',Buffer.from(message),rsa.publicKey,Buffer.from(signature,'base64')),true);
    return {id:config.server,lifecycleState:'RUNNING'};
  });
  assert.equal(result.status,'observed');
});

test('Exoscale signs the exact zonal route and expiration',async()=>{
  const config={provider:'native-exoscale',zone:'de-fra-1',server:id,...keys};
  const result=await inspectNativeInstance(config,async(url,request)=>{
    assert.equal(url,'https://api-de-fra-1.exoscale.com/v2/instance/'+id);
    const auth=request.headers.Authorization;
    const expires=/expires=(\d+)/.exec(auth)[1];
    const expected=createHmac('sha256',secretAccessKey).update('GET /v2/instance/'+id+'\n\n\n\n'+expires).digest('base64');
    assert.ok(auth.endsWith('signature='+expected));
    return {id,state:'running'};
  });
  assert.equal(result.status,'observed');
});

test('Alibaba binds exact ECS instance and Tencent binds exact CVM instance with authenticated read actions',async()=>{
  const ali={provider:'native-alibaba',region:'cn-hangzhou',server:'i-test123456',sessionToken:'mock-sts-token',...keys};
  const ecs=await inspectNativeInstance(ali,async(url,request)=>{
    const target=new URL(url);
    assert.equal(target.hostname,'ecs.cn-hangzhou.aliyuncs.com');
    assert.deepEqual(JSON.parse(target.searchParams.get('InstanceIds')),[ali.server]);
    assert.match(request.headers.Authorization,/^ACS3-HMAC-SHA256 .*x-acs-security-token/);
    return {Instances:{Instance:[{InstanceId:ali.server,Status:'Running',ImageId:'image-123'}]}};
  });
  assert.equal(ecs.reportedImage,'image-123');
  const tencent={provider:'native-tencent',region:'ap-guangzhou',server:'ins-test123456',...keys};
  const cvm=await inspectNativeInstance(tencent,async(url,request)=>{
    assert.equal(url,'https://cvm.tencentcloudapi.com/');
    assert.equal(request.headers['X-TC-Action'],'DescribeInstances');
    assert.equal(request.method,'POST');
    assert.deepEqual(JSON.parse(request.body),{InstanceIds:[tencent.server]});
    assert.match(request.headers.Authorization,/^TC3-HMAC-SHA256 .*\/cvm\/tc3_request/);
    return {Response:{InstanceSet:[{InstanceId:tencent.server,InstanceState:'RUNNING'}]}};
  });
  assert.equal(cvm.resourceId,tencent.server);
  assert.equal((await inspectNativeInstance(tencent,async()=>({Response:{Error:{Code:'AuthFailure'}}}))).status,'unavailable');
});

test('all thirteen providers are present and unsupported responses and path injection fail closed',async()=>{
  assert.equal(Object.keys(nativeInstanceFields).length,13);
  assert.equal((await inspectNativeInstance({provider:'native-vultr',server:'../account',token},async()=>assert.fail())).status,'unavailable');
  assert.equal((await inspectNativeInstance({provider:'native-hetzner',server:'123',token},async()=>({server:{id:456,status:'running'}}))).status,'unavailable');
});
