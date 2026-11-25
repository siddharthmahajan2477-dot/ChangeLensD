const clean = (value, max = 200) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

export function brokerOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
        url.search || url.hash || url.port || !/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}$/i.test(url.hostname)) return null;
    return url.origin;
  } catch { return null; }
}

export function matrixRequest(origin, provider, version, environment) {
  const base = brokerOrigin(origin);
  if (!base || !clean(provider, 100) || !/^[a-f\d]{40}$/i.test(version) || !clean(environment, 100)) {
    throw new Error('A trusted broker, provider, exact commit and target environment are required.');
  }
  const url = new URL('/matrix', base);
  url.searchParams.append('q[][pacticipant]', provider);
  url.searchParams.append('q[][version]', version);
  url.searchParams.set('latestby', 'cvp');
  url.searchParams.set('environment', environment);
  url.searchParams.set('limit', '501');
  return url.href;
}

function safeLink(raw, origin) {
  try {
    const url = new URL(raw);
    return url.origin === origin && !url.username && !url.password && !url.search && !url.hash ? url.href : null;
  } catch { return null; }
}

export function assessMatrix(data, { provider, version, environment, origin }) {
  const unknown = message => ({ status: 'unknown', message, rows: [], observed: 0, partial: false });
  if (!Array.isArray(data?.matrix) || typeof data.summary?.deployable !== 'boolean') {
    return unknown('Pact Broker did not return a complete compatibility decision.');
  }
  if (data.matrix.length > 500) return { ...unknown('The matrix exceeded the 500-result limit.'), partial: true };
  let unresolved = false;
  const rows = [];
  for (const item of data.matrix) {
    if (item?.ignored === true) { unresolved = true; continue; }
    const upstream = item?.consumer?.name === provider && item.consumer.version?.number === version;
    const downstream = item?.provider?.name === provider && item.provider.version?.number === version;
    if (!upstream && !downstream) { unresolved = true; continue; }
    const counterpart = downstream ? item.consumer : item.provider;
    const name = clean(counterpart?.name);
    const versionNumber = clean(counterpart?.version?.number);
    const environments = counterpart?.version?.environments;
    const deployed = Array.isArray(environments) && environments.some(item => item?.name === environment);
    const success = item.verificationResult?.success;
    if (!name || !versionNumber) { unresolved = true; continue; }
    const status = deployed && success === false ? 'failed' :
      deployed && success === true ? 'passed' : 'unknown';
    if (status === 'unknown') unresolved = true;
    rows.push({ name, version: versionNumber, relationship: downstream ? 'consumer' : 'provider', status,
      verifiedAt: clean(item.verificationResult?.verifiedAt, 50),
      link: safeLink(item.verificationResult?._links?.self?.href, origin) });
  }
  rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b), 'en'));
  const failed = rows.some(row => row.status === 'failed');
  const status = failed ? 'blocked' : data.summary.deployable && rows.length && !unresolved ? 'ready' : 'unknown';
  const message = status === 'blocked' ? 'Pact Broker reports a failed contract for a version recorded in this environment.' :
    status === 'ready' ? 'The recorded integrations passed for the selected version and environment.' :
      'A complete compatibility result is unavailable. Check recorded deployments and missing verifications.';
  const fingerprint = createHash('sha256').update(JSON.stringify([data.summary.deployable, unresolved, rows])).digest('hex');
  return { status, message, rows: rows.slice(0, 50), observed: rows.length, partial: rows.length > 50, fingerprint };
}
import { createHash } from 'node:crypto';

