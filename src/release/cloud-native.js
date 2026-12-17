const digest = /^sha256:[a-f0-9]{64}$/;
const label = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const noCloudEvidence = reason => ({ status: 'unavailable', reason });

export function compareCloudArtifacts(rows, expected, source) {
  const base = { ...source, rows, checkedAt: new Date().toISOString() };
  if (!digest.test(expected ?? '') || !rows.length || rows.some(row => !digest.test(row.artifact ?? ''))) {
    return { ...base, ...noCloudEvidence('A complete inventory and an expected artifact digest are required.') };
  }
  const matching = rows.filter(row => row.artifact === expected).length;
  return { ...base, expected, status: matching === rows.length ? 'match' : matching ? 'mixed' : 'mismatch' };
}

export function awsTarget(config) {
  return /^[a-z]{2}-[a-z]+-\d$/.test(config?.region ?? '') && /^\d{12}$/.test(config?.account ?? '') &&
    [config.cluster, config.service, config.container].every(value => typeof value === 'string' && label.test(value));
}

export async function inspectEcs(call, config, expected) {
  const missing = noCloudEvidence('ECS running tasks could not be fully verified.');
  if (!awsTarget(config)) return missing;
  const cluster = 'arn:aws:ecs:' + config.region + ':' + config.account + ':cluster/' + config.cluster;
  const serviceArn = 'arn:aws:ecs:' + config.region + ':' + config.account + ':service/' + config.cluster + '/' + config.service;
  const service = await call('DescribeServices', { cluster, services: [serviceArn] });
  const row = service?.services?.[0];
  if (service?.failures?.length || row?.serviceArn !== serviceArn || row.status !== 'ACTIVE' ||
      !Number.isInteger(row.runningCount) || row.runningCount < 1 || row.runningCount > 100) return missing;
  const listed = await call('ListTasks', { cluster, serviceName: config.service, desiredStatus: 'RUNNING', maxResults: 100 });
  const tasks = listed?.taskArns;
  if (listed?.nextToken || !Array.isArray(tasks) || tasks.length !== row.runningCount || new Set(tasks).size !== tasks.length) return missing;
  const details = await call('DescribeTasks', { cluster, tasks });
  if (details?.failures?.length || details?.tasks?.length !== tasks.length) return missing;
  const byId = new Map(details.tasks.map(task => [task.taskArn, task]));
  const inventory = new Map();
  for (const id of tasks) {
    const task = byId.get(id);
    const container = task?.containers?.find(value => value.name === config.container);
    if (task?.lastStatus !== 'RUNNING' || task.group !== 'service:' + config.service ||
        typeof task.taskDefinitionArn !== 'string' || container?.lastStatus !== 'RUNNING' ||
        !digest.test(container.imageDigest ?? '')) return missing;
    const key = task.taskDefinitionArn + '|' + container.imageDigest;
    const entry = inventory.get(key) ?? { revision: task.taskDefinitionArn.split('/').at(-1), artifact: container.imageDigest, tasks: 0 };
    entry.tasks++;
    inventory.set(key, entry);
  }
  return compareCloudArtifacts([...inventory.values()], expected, {
    provider: 'AWS ECS', service: config.service, scope: 'Running tasks',
    consoleUrl: 'https://' + config.region + '.console.aws.amazon.com/ecs/v2/clusters/' +
      config.cluster + '/services/' + config.service + '/tasks?region=' + config.region
  });
}

export function azureTarget(config) {
  if (!uuid.test(config?.subscription ?? '') || ![config.resourceGroup, config.app, config.container]
    .every(value => typeof value === 'string' && label.test(value))) return null;
  return '/subscriptions/' + config.subscription + '/resourceGroups/' + config.resourceGroup +
    '/providers/Microsoft.App/containerApps/' + config.app;
}

export async function inspectAzure(get, config, expected) {
  const missing = noCloudEvidence('Azure Container Apps traffic and image digests could not be fully verified.');
  const path = azureTarget(config);
  if (!path) return missing;
  const app = await get(path);
  const ingress = app?.properties?.configuration?.ingress;
  if (app?.id?.toLowerCase() !== path.toLowerCase() || app.properties.provisioningState !== 'Succeeded' || !ingress) return missing;
  const revisions = await get(path + '/revisions');
  if (revisions?.nextLink || !Array.isArray(revisions?.value)) return missing;
  const rows = [];
  for (const revision of revisions.value) {
    const share = revision?.properties?.trafficWeight ?? 0;
    if (!Number.isSafeInteger(share) || share < 0 || share > 100) return missing;
    if (!share) continue;
    const expectedId = path + '/revisions/' + revision.name;
    if (!label.test(revision.name ?? '') || revision.id?.toLowerCase() !== expectedId.toLowerCase() ||
        revision.properties.active !== true || revision.properties.provisioningState !== 'Provisioned') return missing;
    const image = revision.properties.template?.containers?.find(container => container.name === config.container)?.image;
    const artifact = typeof image === 'string' ? /@(sha256:[a-f0-9]{64})$/.exec(image)?.[1] : null;
    rows.push({ revision: revision.name, artifact: artifact || null, percent: share });
  }
  if (new Set(rows.map(row => row.revision)).size !== rows.length ||
      rows.reduce((total, row) => total + row.percent, 0) !== 100 || rows.length > 20) return missing;
  return compareCloudArtifacts(rows, expected, {
    provider: 'Azure Container Apps', service: config.app, scope: 'Primary ingress traffic',
    consoleUrl: 'https://portal.azure.com/#resource' + path + '/overview'
  });
}
