const segment = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function cloudRunTarget(value) {
  if (![value?.project, value?.region, value?.service].every(part => typeof part === 'string' && segment.test(part))) return null;
  return 'projects/' + value.project + '/locations/' + value.region + '/services/' + value.service;
}

export async function inspectCloudRun(get, config, expected) {
  const path = cloudRunTarget(config);
  const unknown = reason => ({ status: 'unavailable', reason });
  if (!path) return unknown('The Jira environment has no valid Cloud Run service mapping.');
  const service = await get(path);
  if (service?.name !== path || service.reconciling || !Array.isArray(service.trafficStatuses)) {
    return unknown('Cloud Run serving traffic is unavailable or reconciling.');
  }
  const grouped = new Map();
  for (const target of service.trafficStatuses) {
    const percent = target?.percent ?? 0;
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) return unknown('Invalid Cloud Run traffic share.');
    if (!percent) continue;
    const revision = target.revision?.startsWith(path + '/revisions/') ? target.revision.slice(path.length + 11) : target.revision;
    if (typeof revision !== 'string' || !segment.test(revision)) return unknown('Cloud Run returned an invalid revision.');
    grouped.set(revision, (grouped.get(revision) || 0) + percent);
  }
  if (grouped.size > 10 || [...grouped.values()].reduce((sum, value) => sum + value, 0) !== 100) {
    return unknown('Cloud Run traffic allocations could not be fully verified.');
  }
  const rows = await Promise.all(Array.from(grouped, async ([revision, percent]) => {
    const revisionPath = path + '/revisions/' + revision;
    const data = await get(revisionPath);
    const containers = data?.name === revisionPath ? data.containers : null;
    const image = containers?.length === 1 ? containers[0]?.image : null;
    const artifact = typeof image === 'string' ? /@(sha256:[a-f0-9]{64})$/.exec(image)?.[1] : null;
    return { revision, percent, artifact: artifact || null };
  }));
  const base = { rows, service: config.service, checkedAt: new Date().toISOString(),
    consoleUrl: 'https://console.cloud.google.com/run/detail/' + config.region + '/' + config.service + '/revisions?project=' + config.project };
  if (!expected || rows.some(row => !row.artifact)) return { ...base, ...unknown('Comparison requires an expected artifact and digest-pinned, single-container revisions.') };
  const matches = rows.filter(row => row.artifact === expected).length;
  return { ...base, status: matches === rows.length ? 'match' : matches ? 'mixed traffic' : 'mismatch', expected };
}
