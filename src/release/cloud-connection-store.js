import { kvs } from '@forge/kvs';
import { acquireLease } from '../backend/storage-lease.js';
import { cloudConnectionStatus } from './cloud-connection.js';

function key(projectId) {
  if (!/^\d{1,20}$/.test(String(projectId))) throw Error('Choose a Jira project.');
  return 'cl-cloud-ui:' + projectId;
}

export async function cloudConnections(projectId) {
  return await kvs.getSecret(key(projectId)) ?? [];
}

export async function cloudConnectionStatuses(projectId) {
  return (await cloudConnections(projectId)).map(cloudConnectionStatus);
}

export async function updateCloudConnections(projectId, environment, replacement, expectedVersion) {
  const storageKey = key(projectId);
  const lease = storageKey + ':lease';
  await acquireLease(lease);
  try {
    const connections = await cloudConnections(projectId);
    const current = connections.find(item => item.environment === environment);
    if ((current?.checkedAt ?? '') !== expectedVersion) return false;
    const records = connections.filter(item => item.environment !== environment);
    if (replacement) records.push(replacement);
    if (records.length > 10) return false;
    if (records.length) await kvs.setSecret(storageKey,records);
    else await kvs.deleteSecret(storageKey);
    return true;
  } finally {
    await kvs.delete(lease);
  }
}
