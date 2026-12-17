import api,{getAppContext,route,webTrigger} from '@forge/api';
import {kvs} from '@forge/kvs';
import {createHash} from 'node:crypto';
import {cloudConnections} from './cloud-connection-store.js';
import {inspectCloudConnection} from './cloud-native-forge.js';
import {validatePublicKey,verifyEvidence} from './signed-evidence.js';
import {acquireLease} from '../backend/storage-lease.js';
import {appSailLatestDecision,appSailName,matchesAppSailRun,validateAppSailRun} from './zoho-deployment-run.js';
import {validCloudEnvironment} from './cloud-connection.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const bindingKey=(project,env)=>'cl-zoho-run-binding:'+hash([project,env]);
const latestKey=(issue,env)=>'cl-zoho-run-latest:'+hash([issue,env]);
const install=()=>getAppContext().installationAri.installationId;
const loadConnection=async(project,environment)=>
  (await cloudConnections(project)).find(item=>item.environment===environment && item.provider==='zoho-appsail');

export async function saveAppSailRunBinding({context,payload}) {
  const projectId=String(context.extension.project.id);
  const {environment}=payload;
  if (!validCloudEnvironment(environment)) throw Error('Select a Jira environment.');
  const publicKey=validatePublicKey(payload.publicKey);
  const connection=await loadConnection(projectId,environment);
  if (connection?.zohoEnvironment.toLowerCase()!=='development') {
    return {ok:false,message:'Choose a saved Zoho AppSail Development connection.'};
  }
  const live=await inspectCloudConnection(connection);
  if (!appSailName(live.serviceName)) return {ok:false,message:'Could not verify the AppSail service name. Retest the saved connection.'};
  const url=await webTrigger.getUrl('cl-zoho-appsail-run');
  await kvs.set(bindingKey(projectId,environment),{publicKey,connectionVersion:connection.checkedAt,serviceName:live.serviceName});
  return {ok:true,url,installationId:install(),projectId,environment,serviceName:live.serviceName,zohoOrg:connection.zohoOrg,
    zohoProject:connection.zohoProject,zohoService:connection.zohoService,dataCenter:connection.zohoDataCenter.toLowerCase()};
}

export async function receiveAppSailRun(request) {
  const body=request?.body;
  if (request?.method!=='POST' || typeof body!=='string' || body.length>12000) return {outputKey:'invalid'};
  let hint;
  try {
    const [version,part,signature,extra]=body.trim().split('.');
    if(version!=='cl1'||!part||!signature||extra!==undefined) return {outputKey:'invalid'};
    hint=validateAppSailRun(JSON.parse(Buffer.from(part,'base64url').toString('utf8')));
    if(hint.installationId!==install()) return {outputKey:'invalid'};
  } catch {return {outputKey:'invalid'};}
  try {
    const binding=await kvs.get(bindingKey(hint.projectId,hint.environment));
    if (!binding) return {outputKey:'invalid'};
    let run;
    try {run=validateAppSailRun(verifyEvidence(body.trim(),binding.publicKey));}
    catch {return {outputKey:'invalid'};}
    const connection=await loadConnection(run.projectId,run.environment);
    if (!matchesAppSailRun(run,connection,binding)) return {outputKey:'invalid'};
    const response=await api.asApp().requestJira(route`/rest/api/3/issue/${run.issueKey}?fields=project`);
    if (!response.ok) return {outputKey:[403,404].includes(response.status)?'invalid':'unavailable'};
    const issue=await response.json();
    if (issue.key!==run.issueKey || String(issue.fields?.project?.id)!==run.projectId ||
        !/^\d{1,20}$/.test(String(issue.id))) return {outputKey:'invalid'};
    const key=latestKey(issue.id,run.environment);
    const lease=key+':lease';
    await acquireLease(lease);
    try {
      const record=await kvs.get(key);
      const fingerprint=hash(binding);
      const previous=record?.fingerprint===fingerprint ? record.run : null;
      const decision=appSailLatestDecision(previous,run);
      if (decision==='reject') return {outputKey:'invalid'};
      if (decision==='store') await kvs.set(key,{fingerprint,run});
      return {outputKey:'accepted'};
    } finally {await kvs.delete(lease);}
  } catch {return {outputKey:'unavailable'};}
}

export async function getAppSailDeploymentRun(context,environment) {
  if (!environment) return null;
  const project=String(context.extension.project.id);
  const issue=context.extension.issue;
  const connection=await loadConnection(project,environment);
  if (!connection) return null;
  const [record,binding]=await Promise.all([kvs.get(latestKey(issue.id,environment)),kvs.get(bindingKey(project,environment))]);
  if (!record?.run || !binding || record.fingerprint!==hash(binding) || record.run.issueKey!==issue.key ||
      !matchesAppSailRun(record.run,connection,binding)) return null;
  return record.run;
}
