import { sign, createHash, createHmac, randomUUID } from 'node:crypto';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const numeric = /^[1-9]\d{0,15}$/;
const slug = /^[a-z0-9][a-z0-9-]{0,47}$/;
const state = /^[a-z][a-z0-9 _-]{0,47}$/i;
const opaque = /^[a-z0-9][a-z0-9._:/-]{0,254}$/i;
const credential = /^[!-~]{1,4096}$/;
const cloudKeyId = /^[a-zA-Z0-9]{8,128}$/;
const hash = value=>createHash('sha256').update(value).digest('hex');
const hmac = (key,value)=>createHmac('sha256',key).update(value);
import { nativeInstanceFields } from './provider-instance-fields.js';
const bearer = token=>({Authorization:'Bearer '+token});
const exact = (row,idKey,stateKey,image)=>row ? [row[idKey],row[stateKey],image] : [];
const one = (rows,idField,statusField)=>Array.isArray(rows) && rows.length === 1
  ? exact(rows[0],idField,statusField,rows[0]?.ImageId) : [];
const canSign = c=>cloudKeyId.test(c.accessKeyId??'') && credential.test(c.secretAccessKey??'') &&
  (!c.sessionToken || credential.test(c.sessionToken));

function alibabaHeaders(c,url) {
  if (!canSign(c)) return null;
  const target=new URL(url);
  const headers={'x-acs-action':'DescribeInstances','x-acs-version':'2014-05-26','x-acs-content-sha256':hash(''),
    'x-acs-date':new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),'x-acs-signature-nonce':randomUUID()};
  if (c.sessionToken) headers['x-acs-security-token']=c.sessionToken;
  const signed={host:target.host,...headers};
  const names=Object.keys(signed).sort();
  const canonical=names.map(name=>name+':'+signed[name]+'\n').join('');
  const request=['GET','/',target.search.slice(1),canonical,names.join(';'),headers['x-acs-content-sha256']].join('\n');
  const signature=hmac(c.secretAccessKey,'ACS3-HMAC-SHA256\n'+hash(request)).digest('hex');
  return {...headers,Authorization:'ACS3-HMAC-SHA256 Credential='+c.accessKeyId+',SignedHeaders='+names.join(';')+
    ',Signature='+signature};
}

const tencentBody = c=>JSON.stringify({InstanceIds:[c.server]});

function tencentHeaders(c) {
  if (!canSign(c)) return null;
  const now=new Date();
  const timestamp=Math.floor(now.getTime()/1000);
  const date=now.toISOString().slice(0,10);
  const contentType='application/json; charset=utf-8';
  const canonical=['POST','/','','content-type:'+contentType+'\nhost:cvm.tencentcloudapi.com\n','content-type;host',hash(tencentBody(c))].join('\n');
  const scope=date+'/cvm/tc3_request';
  const signingKey=hmac(hmac(hmac('TC3'+c.secretAccessKey,date).digest(),'cvm').digest(),'tc3_request').digest();
  const signature=hmac(signingKey,['TC3-HMAC-SHA256',timestamp,scope,hash(canonical)].join('\n')).digest('hex');
  return {'Content-Type':contentType,'X-TC-Action':'DescribeInstances','X-TC-Version':'2017-03-12',
    'X-TC-Region':c.region,'X-TC-Timestamp':String(timestamp),...(c.sessionToken?{'X-TC-Token':c.sessionToken}:{}),
    Authorization:'TC3-HMAC-SHA256 Credential='+c.accessKeyId+'/'+scope+', SignedHeaders=content-type;host, Signature='+signature};
}

const queries = {
  'native-alibaba':{
    url:c=>slug.test(c.region)&&/^i-[a-z0-9]{6,60}$/i.test(c.server)&&'https://ecs.'+c.region+'.aliyuncs.com/?InstanceIds='+
      encodeURIComponent(JSON.stringify([c.server]))+'&RegionId='+c.region,
    headers:alibabaHeaders, read:r=>r?.Code ? [] : one(r?.Instances?.Instance,'InstanceId','Status')},
  'native-tencent':{
    url:c=>slug.test(c.region)&&/^ins-[a-z0-9]{6,60}$/i.test(c.server)&&'https://cvm.tencentcloudapi.com/',
    method:'POST',body:tencentBody,headers:tencentHeaders,read:r=>r?.Response?.Error?[]:one(r?.Response?.InstanceSet,'InstanceId','InstanceState')},
  'native-exoscale':{
    url:c=>slug.test(c.zone)&&uuid.test(c.server)&&'https://api-'+c.zone+'.exoscale.com/v2/instance/'+c.server,
    headers:(c,url)=>{
      if (!canSign(c)) return null;
      const expires=Math.floor(Date.now()/1000)+60;
      const signature=hmac(c.secretAccessKey,['GET '+new URL(url).pathname,'','','',expires].join('\n')).digest('base64');
      return {Authorization:'EXO2-HMAC-SHA256 credential='+c.accessKeyId+',expires='+expires+',signature='+signature};
    },
    read:r=>exact(r,'id','state',r?.template?.id)},
  'native-akamai':{
    url:c=>numeric.test(c.server)&&'https://api.linode.com/v4/linode/instances/'+c.server,
    read:r=>exact(r,'id','status',r?.image)},
  'native-hetzner':{
    url:c=>numeric.test(c.server)&&'https://api.hetzner.cloud/v1/servers/'+c.server,
    read:r=>exact(r?.server,'id','status',r?.server?.image?.id)},
  'native-vultr':{
    url:c=>uuid.test(c.server)&&'https://api.vultr.com/v2/instances/'+c.server,
    read:r=>exact(r?.instance,'id','status')},
  'native-upcloud':{
    url:c=>uuid.test(c.server)&&'https://api.upcloud.com/1.3/server/'+c.server,
    read:r=>exact(r?.server,'uuid','state')},
  'native-scaleway':{
    url:c=>slug.test(c.zone)&&uuid.test(c.server)&&'https://api.scaleway.com/instance/v1/zones/'+c.zone+'/servers/'+c.server,
    headers:c=>({'X-Auth-Token':c.token}),
    read:r=>exact(r?.server,'id','state',r?.server?.image?.id)},
  'native-ionos':{
    url:c=>uuid.test(c.datacenter)&&uuid.test(c.server)&&'https://api.ionos.com/cloudapi/v6/datacenters/'+c.datacenter+'/servers/'+c.server,
    read:r=>r?.type === 'server' ? [r.id,r.properties?.vmState] : []},
  'native-ovh':{
    url:c=>/^[a-f0-9]{32}$/i.test(c.project)&&uuid.test(c.server)&&'https://api.eu.ovhcloud.com/1.0/cloud/project/'+c.project+'/instance/'+c.server,
    read:r=>exact(r,'id','status',r?.imageId)},
  'native-stackit':{
    url:c=>uuid.test(c.project)&&slug.test(c.region)&&uuid.test(c.server)&&'https://iaas.api.stackit.cloud/v2/projects/'+c.project+'/regions/'+c.region+'/servers/'+c.server,
    read:r=>exact(r?.server??r,'id','status')},
  'native-ibm':{
    url:c=>slug.test(c.region)&&opaque.test(c.server)&&/^[a-z0-9-]+$/i.test(c.server)&&
      'https://'+c.region+'.iaas.cloud.ibm.com/v1/instances/'+c.server+'?version=2025-01-01&generation=2',
    headers:async(c,_url,get)=>{
      const response = await get('https://iam.cloud.ibm.com/identity/token',{method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
          grant_type:'urn:ibm:params:oauth:grant-type:apikey',apikey:c.token}).toString()});
      return credential.test(response?.access_token??'') ? bearer(response.access_token) : null;
    },
    read:r=>exact(r,'id','status',r?.image?.id)},
  'native-oracle':{
    url:c=>slug.test(c.region)&&/^ocid1\.instance\.oc1\.[a-z0-9.]{5,230}$/.test(c.server)&&
      'https://iaas.'+c.region+'.oraclecloud.com/20160918/instances/'+c.server,
    headers:(c,url)=>{
      if (!/^ocid1\.tenancy\.oc1\.[a-z0-9.]{5,230}$/.test(c.tenant) ||
          !/^ocid1\.user\.oc1\.[a-z0-9.]{5,230}$/.test(c.user) ||
          !/^(?:[a-f0-9]{2}:){15}[a-f0-9]{2}$/i.test(c.fingerprint) ||
          !/^-----BEGIN (?:RSA )?PRIVATE KEY-----/.test(c.privateKey)) return null;
      const target = new URL(url);
      const date = new Date().toUTCString();
      const message = ['(request-target): get '+target.pathname,'host: '+target.host,'date: '+date].join('\n');
      const signature = sign('RSA-SHA256',Buffer.from(message),c.privateKey).toString('base64');
      return {Date:date,Authorization:'Signature version="1",keyId="'+c.tenant+'/'+c.user+'/'+c.fingerprint+
        '",algorithm="rsa-sha256",headers="(request-target) host date",signature="'+signature+'"'};
    },
    read:r=>exact(r,'id','lifecycleState',r?.sourceDetails?.imageId)}
};

export async function inspectNativeInstance(config,get) {
  const unavailable={status:'unavailable',reason:'The native provider API could not confirm the selected instance.'};
  if (!Object.hasOwn(nativeInstanceFields,config?.provider)) return unavailable;
  try {
    const provider=queries[config.provider];
    const url=provider.url(config);
    if (!url || ('token' in nativeInstanceFields[config.provider].fields && !credential.test(config.token??''))) return unavailable;
    const headers=provider.headers ? await provider.headers(config,url,get) : bearer(config.token);
    if (!headers) return unavailable;
    const data=await get(url,{method:provider.method??'GET',headers,body:provider.body?.(config)});
    const [id,reportedState,image]=provider.read(data);
    if (!['string','number'].includes(typeof id) || String(id)!==config.server ||
        typeof reportedState!=='string' || !state.test(reportedState)) return unavailable;
    return {status:'observed',provider:nativeInstanceFields[config.provider].label,
      checkedAt:new Date().toISOString(),resourceId:String(id),scope:'Instance state · '+reportedState,
      ...(['string','number'].includes(typeof image)&&opaque.test(String(image))?{reportedImage:String(image)}:{}),
      reason:'The provider API reports VM lifecycle state. Application rollout and running image verification require separate evidence.'};
  } catch { return unavailable; }
}
