const text = value => typeof value === 'string' && value.trim() === value && value.length >= 1 &&
  value.length <= 150 && !/[\x00-\x1f\x7f]/.test(value);
export function validateRecoveryReceipt(value, now = Date.now()) {
  if (value?.kind !== 'recovery' || !['backup','restore'].includes(value.operation) ||
      !['succeeded','failed'].includes(value.status) || !['aws','gcp','azure','other'].includes(value.provider) ||
      typeof value.installationId !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(value.installationId) ||
      typeof value.projectId !== 'string' || !/^\d{1,20}$/.test(value.projectId) ||
      typeof value.issueKey !== 'string' || !/^[A-Z][A-Z0-9_]*-\d+$/.test(value.issueKey) ||
      ![value.environment,value.resource,value.recoveryPoint,value.eventId].every(text)) throw Error('Invalid recovery receipt.');
  const at = typeof value.at === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value.at) ? Date.parse(value.at) : NaN;
  if (!Number.isFinite(at) || at > now + 60000 || now - at > 30 * 86400000) throw Error('Invalid recovery evidence time.');
  let source;
  if (value.source) {
    const url = new URL(value.source);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.href.length > 500) throw Error('Invalid recovery evidence link.');
    source = url.href;
  }
  const { kind, operation, status, provider, installationId, projectId, issueKey, environment, resource, recoveryPoint, eventId } = value;
  return { kind, operation, status, provider, installationId, projectId, issueKey, environment, resource,
    recoveryPoint, eventId, at:new Date(at).toISOString(), ...(source ? {source} : {}) };
}
