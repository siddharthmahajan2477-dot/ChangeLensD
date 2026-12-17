import api, { route } from '@forge/api';
import { cloudConnectionInput, validCloudEnvironment } from './cloud-connection.js';
import { cloudConnections, cloudConnectionStatuses, updateCloudConnections } from './cloud-connection-store.js';
import { cloudBinding, inspectCloudConnection } from './cloud-native-forge.js';

const projectId = context => context.extension.project.id;

export async function getCloudConnections({context}) {
  const project = projectId(context);
  const response = await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectId=${project}&permissions=ADMINISTER_PROJECTS`);
  const canManage = response.ok && (await response.json()).permissions?.ADMINISTER_PROJECTS?.havePermission === true;
  return {canManage, connections:await cloudConnectionStatuses(project)};
}

export async function manageCloudConnection({context,payload}) {
  const {action,environment,expectedVersion} = payload;
  if (!validCloudEnvironment(environment) || !['test','save','disconnect'].includes(action)) return {ok:false,message:'Choose a valid environment and action.'};
  const project = projectId(context);
  if (action === 'disconnect') {
    const removed = await updateCloudConnections(project,environment,null,expectedVersion);
    return {ok:removed,message:removed?'Browser-managed connection disconnected.':'The connection changed. Reopen setup and retry.'};
  }
  if (action === 'save' && (cloudBinding('CL_NATIVE_CLOUD_CONNECTIONS',project,environment) ||
      cloudBinding('CL_CLOUD_RUN_CONNECTIONS',project,environment))) {
    return {ok:false,message:'This environment already uses deployment-admin configuration. Choose another environment or ask the deployment admin to migrate it.'};
  }
  const connection = payload.config ? cloudConnectionInput(payload) :
    action === 'test' ? (await cloudConnections(project)).find(row => row.environment === environment) : null;
  if (!connection) return {ok:false,message:'Complete the provider fields for this environment.'};
  const result = await inspectCloudConnection(connection);
  const observed = result.status === 'observed' && Boolean(result.deploymentId || result.machines?.length || result.resourceId || result.activeDeployments?.length);
  if (!observed && (!result.rows?.length || result.rows.some(row => !/^sha256:[a-f0-9]{64}$/.test(row.artifact ?? '')))) {
    if (result.diagnostic) return {ok:false,...result.diagnostic};
    return result.accessDenied
      ? {ok:false,reason:'access-denied',message:'The provider denied access. Check the credential and its read permissions, then retest.'}
      : {ok:false,reason:'check-required',message:'Could not read current deployment evidence. Check the workload, provider access and deployment status.'};
  }
  if (action === 'test') return {ok:true,message:observed ? result.deploymentId ? 'Cloud access verified. Observed deployment ' + result.deploymentId + '.' : 'Cloud access verified. '+result.scope+'.' :
    'Cloud access verified. Read ' + result.rows.length + ' active revision or task group(s).'};
  const saved = await updateCloudConnections(project,environment,{...connection,checkedAt:result.checkedAt},expectedVersion);
  return {ok:saved,message:saved?'Connection tested and saved.':'The connection changed or the project limit of 10 was reached. Refresh setup and retry.'};
}
