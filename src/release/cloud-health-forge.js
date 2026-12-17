import api from '@forge/api';
import {kvs} from '@forge/kvs';
import {createHash} from 'node:crypto';
import {cloudConnections} from './cloud-connection-store.js';
import {validCloudEnvironment} from './cloud-connection.js';
import {healthEndpoint,cloudHealthResult} from './cloud-verification.js';

const key=(project,environment)=>'cl-health:'+createHash('sha256').update(JSON.stringify([project,environment])).digest('hex');

async function configuredConnection(project,environment) {
  if (!validCloudEnvironment(environment)) return null;
  return (await cloudConnections(project)).find(row=>row.environment===environment)??null;
}

export async function saveCloudHealth({context,payload}) {
  const project=String(context.extension.project.id);
  const {environment,endpoint}=payload;
  const connection=await configuredConnection(project,environment);
  if (!connection) return {ok:false,message:'Save the cloud connection for this environment first.'};
  if (endpoint==='') {
    await kvs.delete(key(project,environment));
    return {ok:true,message:'Health endpoint removed.'};
  }
  const target=healthEndpoint(endpoint);
  if (!target) return {ok:false,message:'Enter a public HTTPS health URL such as https://app.example.com/health.'};
  await kvs.set(key(project,environment),{url:target.url,connectionVersion:connection.checkedAt});
  return {ok:true,message:'Health endpoint saved. Run the check from the Jira issue after deployment.'};
}

export async function readCloudHealth(project,environment,run) {
  try {
    const connection=await configuredConnection(project,environment);
    if (!connection) return {state:'unconfigured'};
    const config=await kvs.get(key(project,environment));
    const target=healthEndpoint(config?.url);
    if (!target || config.connectionVersion!==connection.checkedAt) return {state:'unconfigured'};
    if (!run) return {state:'configured'};
    const checkedAt=new Date().toISOString();
    try {
      const response=await api.fetch(target.url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(5000),
        headers:{Accept:'application/json, text/plain'}});
      return cloudHealthResult(response.status,checkedAt);
    } catch {return {state:'unavailable',checkedAt};}
  } catch {return {state:'unavailable'};}
}
