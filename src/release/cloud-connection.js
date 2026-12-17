import { nativeInstanceFields } from './provider-instance-fields.js';
import { clusterHosts } from './customer-cloud.js';
const clusterFields = {endpoint:'Kubernetes API HTTPS origin',namespace:'Namespace',workload:'Deployment name',
  container:'Container name',token:'Read-only API token'};

export const cloudProviders = {
  'firebase-hosting': {label:'Google Firebase Hosting',fields:{site:'Hosting site ID',clientEmail:'Service account email',privateKey:'Service account private key'},secrets:['privateKey']},
  'aws-lambda': {label:'AWS Lambda',fields:{region:'AWS region',account:'AWS account ID',service:'Function name',alias:'Function alias',accessKeyId:'Access key ID',secretAccessKey:'Secret access key',sessionToken:'Session token (optional)'},secrets:['accessKeyId','secretAccessKey','sessionToken']},
  'azure-app-service': {label:'Azure App Service',fields:{subscription:'Subscription ID',resourceGroup:'Resource group',app:'Web app name',tenantId:'Tenant ID',clientId:'Client ID',clientSecret:'Client secret'},secrets:['clientSecret']},
  'zoho-appsail': {label:'Zoho Catalyst AppSail',fields:{
    zohoDataCenter:'Zoho data center (US, EU, IN, AU, CA, JP, SA)',zohoEnvironment:'Catalyst environment (Development or Production)',
    zohoOrg:'Catalyst organization ID',zohoProject:'Catalyst project ID',zohoService:'AppSail service ID',
    clientId:'Zoho OAuth client ID',clientSecret:'Zoho OAuth client secret',refreshToken:'Zoho OAuth refresh token'
  },secrets:['clientSecret','refreshToken']},
  ...nativeInstanceFields,
  northflank: {label:'Northflank',fields:{project:'Northflank project ID',service:'Service ID',token:'Northflank API token'},secrets:['token']},
  openstack: {label:'OpenStack Nova',fields:{endpoint:'Nova HTTPS API base URL ending in /v2.1',tenant:'OpenStack project ID',server:'Server UUID',token:'Keystone project-scoped token'},secrets:['token']},
  ...Object.fromEntries(Object.entries(clusterHosts).map(([id,label])=>[id,{
    label:id === 'kubernetes' ? label : label+' (Kubernetes API)',fields:clusterFields,secrets:['token']
  }])),
  heroku: {label:'Heroku',fields:{app:'Heroku app UUID',token:'Heroku access token'},secrets:['token']},
  railway: {label:'Railway',fields:{service:'Railway service ID',providerEnvironment:'Railway environment ID',token:'Railway project token'},secrets:['token']},
  fly: {label:'Fly.io Machines',fields:{app:'Fly.io app name',token:'Fly.io access token'},secrets:['token']},
  digitalocean: {label:'DigitalOcean App Platform',fields:{app:'App UUID',token:'DigitalOcean access token'},secrets:['token']},
  'cloudflare-pages': {label:'Cloudflare Pages',fields:{account:'Cloudflare account ID',project:'Pages project name',token:'Cloudflare API token'},secrets:['token']},
  cloudflare: {label:'Cloudflare Workers',fields:{account:'Cloudflare account ID',script:'Worker script name',token:'Cloudflare API token'},secrets:['token']},
  render: {label:'Render',fields:{service:'Render service ID',token:'Render API key'},secrets:['token']},
  vercel: {label:'Vercel (production hostname)',fields:{project:'Vercel project ID',team:'Vercel team ID',hostname:'Production hostname',token:'Vercel access token'},secrets:['token']},
  netlify: {label:'Netlify',fields:{site:'Netlify site ID',token:'Netlify access token'},secrets:['token']},
  aws: { label: 'AWS ECS', fields: {region:'AWS region',account:'AWS account ID',cluster:'ECS cluster',service:'ECS service',container:'Container name',accessKeyId:'Access key ID',secretAccessKey:'Secret access key',sessionToken:'Session token (optional)'}, secrets:['accessKeyId','secretAccessKey','sessionToken'] },
  azure: { label: 'Azure Container Apps', fields: {subscription:'Subscription ID',resourceGroup:'Resource group',app:'Container app',container:'Container name',tenantId:'Tenant ID',clientId:'Client ID',clientSecret:'Client secret'}, secrets:['clientSecret'] },
  gcp: { label: 'Google Cloud Run', fields: {project:'Google Cloud project ID',region:'Cloud Run region',service:'Cloud Run service',clientEmail:'Service account email',privateKey:'Service account private key'}, secrets:['privateKey'] }
};

export const validCloudEnvironment = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_. -]{0,63}$/.test(value) && value === value.trim();

export function cloudConnectionInput({provider, environment, config}) {
  if (!Object.hasOwn(cloudProviders,provider) || !validCloudEnvironment(environment) || !config ||
      Object.keys(config).some(key => !Object.hasOwn(cloudProviders[provider].fields,key))) return null;
  const record = {provider,environment};
  for (const key of Object.keys(cloudProviders[provider].fields)) {
    const value = config[key];
    if (key === 'sessionToken' && !value) continue;
    if (typeof value !== 'string' || !value.trim() || value.length > (key === 'privateKey' ? 8192 : 4096)) return null;
    record[key] = value.trim();
  }
  return record;
}

export const cloudConnectionStatus = record => ({
  provider:record.provider, environment:record.environment, resource:record.zohoService ?? record.service ?? record.app ?? record.site ?? record.hostname ?? record.script ?? record.workload ?? record.server ?? record.project, checkedAt:record.checkedAt
});
