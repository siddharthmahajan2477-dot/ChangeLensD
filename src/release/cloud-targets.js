import { noCloudEvidence } from './cloud-native.js';

const name = /^[a-zA-Z0-9_-]{1,128}$/;
const version = /^[1-9][0-9]*$/;
const guid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function lambdaAliasTarget(config) {
  if (!/^[a-z]{2}-[a-z]+-[1-9][0-9]*$/.test(config.region) ||
      !/^\d{12}$/.test(config.account) || !name.test(config.service) || config.service.length > 64 ||
      !name.test(config.alias) || /^\d+$/.test(config.alias)) return null;
  return {
    path:'/2015-03-31/functions/'+config.service+'/aliases/'+config.alias,
    arn:'arn:aws:lambda:'+config.region+':'+config.account+':function:'+config.service+':'+config.alias
  };
}

export async function inspectLambdaAlias(read, config, target) {
  const data = await read(target.path);
  const weights = Object.entries(data?.RoutingConfig?.AdditionalVersionWeights ?? {});
  if (data?.AliasArn !== target.arn || data.Name !== config.alias || !version.test(data.FunctionVersion ?? '') ||
      weights.some(([id,weight]) => !version.test(id) || id === data.FunctionVersion || !Number.isFinite(weight) || weight < 0) ||
      weights.reduce((sum,[,weight]) => sum + weight,0) > 1) return noCloudEvidence('Lambda alias routing is unavailable.');
  const versions = weights.filter(([,weight])=>weight>0).map(([id,weight])=>({id,percent:Math.round(weight*10000)/100}));
  const primary = 1-weights.reduce((sum,[,weight])=>sum+weight,0);
  if(primary>0) versions.unshift({id:data.FunctionVersion,percent:Math.round(primary*10000)/100});
  return {status:'observed',provider:'AWS Lambda',scope:'Configured alias traffic',resourceId:target.arn,versions};
}

export async function inspectFirebaseHosting(read, config) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(config.site)) return noCloudEvidence('Invalid Firebase Hosting site.');
  const site = 'sites/'+config.site;
  const channel = site+'/channels/live';
  const data = await read(channel);
  if (data?.name !== channel) return noCloudEvidence('Firebase Hosting live channel is unavailable.');
  const release = data.release;
  const belongs = (value,prefix) => typeof value==='string' && value.startsWith(prefix) && name.test(value.slice(prefix.length));
  if ((!belongs(release?.name,channel+'/releases/') && !belongs(release?.name,site+'/releases/')) ||
      !belongs(release?.version?.name,site+'/versions/') || !['DEPLOY','ROLLBACK'].includes(release.type)) {
    return {status:'observed',provider:'Firebase Hosting',scope:'Live channel visible, deploy version unavailable',resourceId:channel};
  }
  return {status:'observed',provider:'Firebase Hosting',scope:'Current live channel release',deploymentId:release.name+' · '+release.version.name};
}

export function appServiceTarget(config) {
  if (!guid.test(config.subscription) || !/^[\w.()-]{1,90}$/.test(config.resourceGroup) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,59}$/.test(config.app)) return null;
  return '/subscriptions/'+config.subscription+'/resourceGroups/'+config.resourceGroup+'/providers/Microsoft.Web/sites/'+config.app;
}

export async function inspectAppService(read, target) {
  const data = await read(target+'/deployments','2025-03-01');
  if (!Array.isArray(data?.value)) return noCloudEvidence('App Service deployment records are unavailable.');
  const prefix = (target+'/deployments/').toLowerCase();
  const active = data.value.filter(row=>row?.properties?.active===true &&
    typeof row.id==='string' && row.id.toLowerCase().startsWith(prefix) && name.test(row.id.slice(prefix.length)));
  if (active.length !== 1 || data.nextLink) return {status:'observed',provider:'Azure App Service',
    scope:'Deployment records visible, no unique active record verified',resourceId:target};
  return {status:'observed',provider:'Azure App Service',scope:'Active deployment record',deploymentId:active[0].id.slice(prefix.length)};
}
