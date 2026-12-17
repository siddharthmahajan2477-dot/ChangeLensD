import api, { getAppContext } from '@forge/api';
import { createHash, createHmac } from 'node:crypto';
import { awsTarget, azureTarget, inspectAzure, inspectEcs, noCloudEvidence } from './cloud-native.js';
import { hostingServices, inspectHostedDeployment } from './hosted-cloud.js';
import { clusterHosts, inspectCustomerCloud } from './customer-cloud.js';
import { inspectNativeInstance } from './provider-instances.js';
import { nativeInstanceFields } from './provider-instance-fields.js';
import { cloudConnections } from './cloud-connection-store.js';
import { cloudDiagnostic } from './cloud-verification.js';
import { inspectAppSail } from './zoho-appsail.js';
import { liveCloudRun, inspectCloudRunConnection, googleServiceToken } from './cloud-run-forge.js';

import { appServiceTarget, inspectAppService, inspectFirebaseHosting, inspectLambdaAlias, lambdaAliasTarget } from './cloud-targets.js';

const hash = text => createHash('sha256').update(text).digest('hex');
const hmac = (key, text) => createHmac('sha256', key).update(text).digest();
const guid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function cloudBinding(variable, projectId, environment) {
  const value = JSON.parse(process.env[variable] || '[]');
  const installationId = getAppContext().installationAri.installationId;
  const entries = Array.isArray(value) ? value.filter(item => item?.installationId === installationId &&
    String(item.projectId) === String(projectId) && item.environment === environment) : [];
  if (entries.length > 1) throw Error('Duplicate cloud bindings');
  return entries[0] ?? null;
}

function awsCall(config,fetchCloud,service) {
  if (!/^[A-Z0-9]{16,32}$/.test(config.accessKeyId ?? '') ||
      typeof config.secretAccessKey !== 'string' || !config.secretAccessKey) throw Error('Invalid AWS credentials');
  return async (path, method, body, headers = {}) => {
    const host = service + '.' + config.region + '.amazonaws.com';
    const timestamp = new Date().toISOString().replace(/[:-]|\.\d{3}/g,'');
    const date = timestamp.slice(0,8);
    headers = {...headers,host,'x-amz-date':timestamp};
    if (config.sessionToken) headers['x-amz-security-token'] = config.sessionToken;
    const names = Object.keys(headers).sort();
    const signed = names.join(';');
    const canonical = names.map(name => name + ':' + headers[name] + '\n').join('');
    const scope = date + '/' + config.region + '/' + service + '/aws4_request';
    const signer = hmac(hmac(hmac(hmac('AWS4' + config.secretAccessKey,date),config.region),service),'aws4_request');
    const request = [method,path,'',canonical,signed,hash(body ?? '')].join('\n');
    const signature = hmac(signer,['AWS4-HMAC-SHA256',timestamp,scope,hash(request)].join('\n')).toString('hex');
    const {host: _host, ...sent} = headers;
    const response = await fetchCloud('https://' + host + path, {method,body,redirect:'error',headers:{
      ...sent, Authorization:'AWS4-HMAC-SHA256 Credential=' + config.accessKeyId + '/' + scope + ', SignedHeaders=' + signed + ', Signature=' + signature
    }});
    return response.ok ? response.json() : null;
  };
}

function ecsCall(config,fetchCloud) {
  if (!awsTarget(config)) throw Error('Invalid ECS target');
  const read = awsCall(config,fetchCloud,'ecs');
  return (action,input) => read('/','POST',JSON.stringify(input),{
    'content-type':'application/x-amz-json-1.1','x-amz-target':'AmazonEC2ContainerServiceV20141113.'+action
  });
}

async function azureCall(config,fetchCloud) {
  if (!guid.test(config.tenantId ?? '') || !guid.test(config.clientId ?? '') ||
      typeof config.clientSecret !== 'string' || !config.clientSecret) throw Error('Invalid Azure configuration');
  const response = await fetchCloud('https://login.microsoftonline.com/' + config.tenantId + '/oauth2/v2.0/token', {
    method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,
      scope:'https://management.azure.com/.default',grant_type:'client_credentials'}).toString()
  });
  if (!response.ok) throw Error('Could not authorize Azure');
  const {access_token: token} = await response.json();
  if (typeof token !== 'string' || !token) throw Error('No Azure access token');
  return async (path,version='2026-01-01') => {
    const data = await fetchCloud('https://management.azure.com' + path + '?api-version=' + version, {
      redirect:'error',headers:{Authorization:'Bearer '+token, Accept:'application/json'}
    });
    return data.ok ? data.json() : null;
  };
}

async function readCloudConnection(config,expected,fetchCloud) {
  try {
    if (config.provider === 'zoho-appsail') return await inspectAppSail(config,async (url,request)=>{
      const response=await fetchCloud(url,{...request,redirect:'error'});
      return response.ok ? response.json() : null;
    });
    if (Object.hasOwn(nativeInstanceFields,config.provider)) return await inspectNativeInstance(config,async (url,request) => {
      const response = await fetchCloud(url,{...request,redirect:'error',headers:{Accept:'application/json',...request.headers}});
      return response.ok ? response.json() : null;
    });
    if (Object.hasOwn(clusterHosts,config.provider) || config.provider === 'openstack') return await inspectCustomerCloud(config,async (url,headers) => {
      const response = await fetchCloud(url,{method:'GET',redirect:'error',headers:{Accept:'application/json',...headers}});
      return response.ok ? response.json() : null;
    });
    if (Object.hasOwn(hostingServices,config.provider)) return await inspectHostedDeployment(config,async (url,token,request) => {
      const response = await fetchCloud(url,{method:'GET',...request,redirect:'error',headers:{Accept:'application/json',...(request?.headers ?? {Authorization:'Bearer '+token})}});
      return response.ok ? response.json() : null;
    });
    if (config.provider === 'aws-lambda') {
      const target = lambdaAliasTarget(config);
      if (!target) return noCloudEvidence('Invalid Lambda function or alias.');
      const read = awsCall(config,fetchCloud,'lambda');
      return await inspectLambdaAlias(path=>read(path,'GET'),config,target);
    }
    if (config.provider === 'azure-app-service') {
      const target = appServiceTarget(config);
      if (!target) return noCloudEvidence('Invalid App Service resource mapping.');
      return await inspectAppService(await azureCall(config,fetchCloud),target);
    }
    if (config.provider === 'firebase-hosting') {
      const token = await googleServiceToken(config,fetchCloud,'https://www.googleapis.com/auth/firebase.hosting.readonly');
      if (!token) return noCloudEvidence('Firebase Hosting credential could not be authorized.');
      return await inspectFirebaseHosting(async path=>{
        const response=await fetchCloud('https://firebasehosting.googleapis.com/v1beta1/'+path,{
          redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json'}
        });
        return response.ok ? response.json() : null;
      },config);
    }
    if (config.provider === 'aws') return await inspectEcs(ecsCall(config,fetchCloud),config,expected);
    if (config.provider === 'azure' && azureTarget(config)) return await inspectAzure(await azureCall(config,fetchCloud),config,expected);
    if (config.provider === 'gcp') return { ...await inspectCloudRunConnection(config,expected,fetchCloud), provider:'Google Cloud Run', scope:'Primary service traffic' };
  } catch {
    return noCloudEvidence('The mapped cloud service or its read credential is unavailable.');
  }
  return noCloudEvidence('Unknown cloud provider in the environment mapping.');
}

export async function inspectCloudConnection(config, expected) {
  let diagnostic;
  const result=await readCloudConnection(config,expected,async (...args)=>{
    const response=await api.fetch(...args);
    diagnostic ??= cloudDiagnostic(response.status);
    return response;
  });
  if (result.status==='observed' && !result.checkedAt) return {...result,checkedAt:new Date().toISOString()};
  if(result.status!=='unavailable' || !diagnostic) return result;
  return {...result,diagnostic,accessDenied:['access-denied','authentication-required'].includes(diagnostic.reason)};
}

export async function checkLiveCloud(project, environment, expected, useProjectConnection = true) {
  try {
    // Only release-admin mappings can validate the live target for a rollback.
    const saved = useProjectConnection && (await cloudConnections(project)).find(item => item.environment === environment);
    if (saved) return await inspectCloudConnection(saved,expected);
    const config = cloudBinding('CL_NATIVE_CLOUD_CONNECTIONS', project, environment);
    if (config && config.provider !== 'gcp') return await inspectCloudConnection(config,expected);
    return { ...await liveCloudRun(project, environment, expected), provider:'Google Cloud Run', scope:'Primary service traffic' };
  } catch {
    return noCloudEvidence('The mapped cloud service or its read credential is unavailable.');
  }
}
