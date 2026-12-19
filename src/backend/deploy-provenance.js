// The release environment may provide a timestamp from the deployment record.
// Forge supplies the runtime version but does not expose its deployment timestamp.
export async function storeDeployProvenance(storage, runtime, deployment) {
  const { appVersion, environmentType } = runtime;
  if (!appVersion || !environmentType) return null;
  const key = 'cl-deploy-provenance:' + environmentType;
  const existing = await storage.get(key);
  if (existing?.version === appVersion) return existing;
  const deployedAt = deployment?.version === appVersion && Number.isFinite(Date.parse(deployment.at))
    ? new Date(deployment.at).toISOString() : null;
  const record = { version: appVersion, deployedAt, environment: environmentType };
  await storage.set(key, record);
  return record;
}
