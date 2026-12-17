const name = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const novaPath = /^\/v2(?:\.1)?(?:\/[a-f0-9]{32})?\/?$/;

export const clusterHosts = {
  kubernetes:'Kubernetes', openshift:'Red Hat OpenShift',
  oracle:'Oracle Cloud Infrastructure', ibm:'IBM Cloud', alibaba:'Alibaba Cloud', tencent:'Tencent Cloud',
  akamai:'Akamai Cloud (Linode)', vultr:'Vultr', hetzner:'Hetzner Cloud',
  ovh:'OVHcloud', scaleway:'Scaleway', ionos:'IONOS Cloud', exoscale:'Exoscale', upcloud:'UpCloud', stackit:'STACKIT'
};

export function customerCloudEndpoint(value, nova = false) {
  try {
    const endpoint = new URL(value);
    const host = endpoint.hostname.toLowerCase();
    const labels = host.split('.');
    if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password ||
        endpoint.search || endpoint.hash || labels.length < 2 || !labels.every(label=>name.test(label)) ||
        !/^[a-z]/.test(labels.at(-1)) || /(?:^|\.)(localhost|local|internal|lan|home|arpa)$/.test(host) ||
        (nova ? !novaPath.test(endpoint.pathname) : endpoint.pathname !== '/')) return null;
    return {origin:endpoint.origin,base:endpoint.origin+(nova ? endpoint.pathname.replace(/\/$/,'') : '')};
  } catch { return null; }
}

export async function inspectCustomerCloud(config,get) {
  const nova = config.provider === 'openstack';
  const endpoint = customerCloudEndpoint(config.endpoint,nova);
  const unavailable = {status:'unavailable',reason:'Could not read the exact workload from the approved API endpoint.'};
  if (!endpoint || typeof config.token !== 'string' || !/^[\x21-\x7e]+$/.test(config.token)) return unavailable;
  const checkedAt = new Date().toISOString();
  if (nova) {
    if (!uuid.test(config.server) || !/^[a-f0-9]{32}$/i.test(config.tenant)) return unavailable;
    const response = await get(endpoint.base+'/servers/'+config.server,{'X-Auth-Token':config.token});
    const server = response?.server;
    if (server?.id !== config.server || server.tenant_id !== config.tenant ||
        typeof server.status !== 'string' || !/^[A-Z_]{2,32}$/.test(server.status) || server.status === 'UNKNOWN') return unavailable;
    return {status:'observed',provider:'OpenStack Nova',checkedAt,resourceId:server.id,
      scope:'Server state · '+server.status, ...(uuid.test(server.image?.id ?? '') ? {reportedImage:server.image.id} : {}),
      reason:'Nova reports the VM state and boot image when available.'};
  }
  if (!Object.hasOwn(clusterHosts,config.provider) ||
      ![config.namespace,config.workload,config.container].every(part=>typeof part === 'string' && name.test(part))) return unavailable;
  const deployment = await get(endpoint.base+'/apis/apps/v1/namespaces/'+config.namespace+'/deployments/'+config.workload,
    {Authorization:'Bearer '+config.token});
  const {metadata,status,spec} = deployment ?? {};
  const image = spec?.template?.spec?.containers?.find(row=>row.name === config.container)?.image;
  const replicas = spec?.replicas ?? 1;
  if (deployment?.kind !== 'Deployment' || deployment.apiVersion !== 'apps/v1' ||
      metadata?.namespace !== config.namespace || metadata.name !== config.workload ||
      !uuid.test(metadata.uid ?? '') || !Number.isSafeInteger(metadata.generation) ||
      status?.observedGeneration !== metadata.generation || metadata.deletionTimestamp ||
      !Number.isSafeInteger(replicas) || replicas < 0 || typeof image !== 'string' ||
      !/^[\x21-\x7e]{1,512}$/.test(image)) return unavailable;
  const available = status.availableReplicas ?? 0;
  const updated = status.updatedReplicas ?? 0;
  const total = status.replicas ?? 0;
  if (![available,updated,total].every(value=>Number.isSafeInteger(value) && value >= 0)) return unavailable;
  return {status:'observed',provider:'Kubernetes API',checkedAt,resourceId:metadata.uid,reportedImage:image,
    scope:available+' available · '+updated+' updated · '+total+' total · '+replicas+' desired',
    reason:'The deployment controller reports replica counts and the configured image. Running image digests and traffic routing require separate evidence.'};
}
