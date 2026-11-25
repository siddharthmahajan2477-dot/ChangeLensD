const slug = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const sha = /^[a-f\d]{40}$/i;
const maxBytes = 256 * 1024;

export function bitbucketTarget(input) {
  const { workspace, repository, kind } = input ?? {};
  if (typeof workspace !== 'string' || typeof repository !== 'string' || !slug.test(workspace) || !slug.test(repository)) {
    throw new Error('Enter the Bitbucket workspace and repository slugs.');
  }
  const root = `/2.0/repositories/${workspace}/${repository}`;
  if (kind === 'pull-request' && typeof input.number === 'string' && /^[1-9]\d{0,9}$/.test(input.number)) {
    return { kind, path: `${root}/pullrequests/${input.number}`, number: Number(input.number),
      link: `https://bitbucket.org/${workspace}/${repository}/pull-requests/${input.number}` };
  }
  if (kind === 'dependencies' && typeof input.commit === 'string' && sha.test(input.commit)) {
    return { kind, path: `${root}/src/${input.commit.toLowerCase()}/package.json`, commit: input.commit.toLowerCase() };
  }
  if (kind === 'lockfile' && typeof input.commit === 'string' && sha.test(input.commit)) {
    return { kind, path: `${root}/src/${input.commit.toLowerCase()}/package-lock.json`, commit: input.commit.toLowerCase() };
  }
  throw new Error('Enter a pull request number or a full 40-character commit SHA.');
}

function dependencies(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid manifest.');
  const visible = [];
  let total = 0;
  for (const group of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    if (!Object.hasOwn(data, group)) continue;
    const entries = data[group];
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw new Error('Invalid dependency group.');
    for (const [name, value] of Object.entries(entries)) {
      if (!/^(?:@[a-z\d._-]+\/)?[a-z\d._-]+$/i.test(name) || name.length > 214 || typeof value !== 'string') {
        throw new Error('Invalid dependency.');
      }
      total++;
      if (visible.length < 200) {
        const version = /^[a-zA-Z0-9^~*<>=| ._+\-]{1,200}$/.test(value) ? value : null;
        visible.push({ name, group, version });
      }
    }
  }
  return { dependencies: visible, total };
}

export async function readBitbucket(target, fetchResource) {
  const response = await fetchResource(target.path);
  if (!response.ok) {
    return { status: 'unavailable', message: `Bitbucket could not return this resource (HTTP ${response.status}). Check the identifier and repository access.` };
  }
  try {
    const limit = target.kind === 'lockfile' ? 1024 * 1024 : maxBytes;
    if (Number(response.headers?.get('content-length')) > limit) throw new Error('Large response.');
    const text = await response.text();
    if (Buffer.byteLength(text) > limit) throw new Error('Large response.');
    const data = JSON.parse(text);
    if (target.kind === 'dependencies') {
      return { status: 'available', kind: target.kind, commit: target.commit, ...dependencies(data) };
    }
    if (target.kind === 'lockfile') return { status: 'available', kind: target.kind, commit: target.commit, ...scanLockfile(data) };
    if (data?.id !== target.number || !['OPEN', 'MERGED', 'DECLINED', 'SUPERSEDED'].includes(data.state) ||
        typeof data.title !== 'string') throw new Error('Unexpected pull request.');
    const participants = Array.isArray(data.participants) ? data.participants : null;
    return {
      status: 'available', kind: target.kind, title: data.title.slice(0, 255), state: data.state, url: target.link,
      commit: typeof data.source?.commit?.hash === 'string' && /^[a-f\d]{7,40}$/i.test(data.source.commit.hash) ? data.source.commit.hash : null,
      approvals: participants?.filter(person => person?.approved === true).length ?? null,
      changesRequested: participants?.filter(person => person?.state === 'changes_requested').length ?? null
    };
  } catch {
    return { status: 'unavailable', message: 'Bitbucket returned unsupported content or exceeded the size limit.' };
  }
}
import { scanLockfile } from './lockfile.js';

