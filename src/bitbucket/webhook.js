import { createHmac, timingSafeEqual } from 'node:crypto';

function singleHeader(headers, name) {
  const values = Object.entries(headers ?? {})
    .filter(([key]) => key.toLowerCase() === name).flatMap(([, value]) => value);
  return values.length === 1 && typeof values[0] === 'string' ? values[0] : '';
}

export function matchSignedPullRequest(request, config) {
  const { secret, repository, repositoryUuid, projectKey } = config;
  if (typeof secret !== 'string' || secret.length < 32 ||
      !/^[a-z\d][a-z\d_-]{0,99}\/[a-z\d][a-z\d_-]{0,99}$/i.test(repository ?? '') ||
      !/^\{[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\}$/i.test(repositoryUuid ?? '') ||
      !/^[A-Z][A-Z0-9_]{0,49}$/.test(projectKey ?? '')) return { status: 'unavailable' };
  if (request?.method !== 'POST' || typeof request.body !== 'string' ||
      Buffer.byteLength(request.body) > 256 * 1024) return { status: 'invalid' };
  const signature = /^sha256=([a-f\d]{64})$/i.exec(singleHeader(request.headers, 'x-hub-signature'));
  const expected = createHmac('sha256', secret).update(request.body, 'utf8').digest();
  if (!signature || !timingSafeEqual(expected, Buffer.from(signature[1], 'hex'))) return { status: 'invalid' };
  if (!['pullrequest:created', 'pullrequest:updated'].includes(singleHeader(request.headers, 'x-event-key'))) return { status: 'accepted' };
  let body;
  try { body = JSON.parse(request.body); } catch { return { status: 'invalid' }; }
  const pr = body?.pullrequest;
  if (typeof body?.repository?.uuid !== 'string' || body.repository.uuid.toLowerCase() !== repositoryUuid.toLowerCase() ||
      typeof body.repository.full_name !== 'string' || body.repository.full_name.toLowerCase() !== repository.toLowerCase() ||
      !Number.isSafeInteger(pr?.id) || pr.id < 1) return { status: 'invalid' };
  const pattern = new RegExp(`(?<![A-Z0-9_])${projectKey}-[1-9]\\d{0,14}(?![A-Z0-9_])`, 'gi');
  const referenced = [pr.title, pr.source?.branch?.name].filter(value => typeof value === 'string').join(' ').slice(0, 1500);
  const keys = [...new Set([...referenced.matchAll(pattern)].map(match => match[0].toUpperCase()))];
  if (keys.length > 4) return { status: 'invalid' };
  return { status: 'accepted', keys, id: pr.id, url: `https://bitbucket.org/${repository}/pull-requests/${pr.id}` };
}
