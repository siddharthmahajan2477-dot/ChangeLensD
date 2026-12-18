import { createPrivateKey, sign } from 'node:crypto';
import api from '@forge/api';
import { kvs } from '@forge/kvs';

const id = value => typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) && Number.isSafeInteger(Number(value));
const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
const bindingKey = (project, repository) => 'cl-github-customer-app:' + project + ':' + repository;

function jwt(app) {
  const now = Math.floor(Date.now() / 1000);
  const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const body = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iss: app.appId, iat: now - 60, exp: now + 480 });
  const key = createPrivateKey(app.privateKey.replace(/\\n/g, '\n'));
  return body + '.' + sign('RSA-SHA256', Buffer.from(body), key).toString('base64url');
}

async function installationToken(app, installation, repo) {
  if (!id(installation) || !id(repo)) return null;
  const response = await api.fetch('https://api.github.com/app/installations/' + installation + '/access_tokens', {
    method: 'POST', redirect: 'error', headers: { ...headers, Authorization: 'Bearer ' + jwt(app), 'Content-Type': 'application/json' },
    body: JSON.stringify({ repository_ids: [Number(repo)], permissions: { actions: 'read', contents: 'read', pull_requests: 'read' } })
  });
  if (response.status !== 201) return null;
  const result = await response.json();
  return typeof result.token === 'string' && /^[!-~]+$/.test(result.token) ? result.token : null;
}

export async function savedGitHubAppToken(projectId, repoId) {
  const app = await kvs.getSecret(bindingKey(projectId, repoId));
  if (!app) return undefined;
  try { return await installationToken(app, app.installationId, repoId); }
  catch { return null; }
}

export async function bindGitHubApp(projectId, policy, credentials, verify) {
  const { appId, installationId, privateKey } = credentials;
  const repositoryId = policy.githubRepoId;
  if (![appId, installationId, repositoryId].every(id) ||
      typeof privateKey !== 'string' || privateKey.length > 8192 ||
      !/^-----BEGIN (?:RSA )?PRIVATE KEY-----/.test(privateKey)) {
    return { status: 'unavailable', message: 'Enter the numeric App and installation IDs and the PEM private key.' };
  }

  const app = { appId, installationId, privateKey };
  let token;
  try { token = await installationToken(app, installationId, repositoryId); }
  catch {
    return { status: 'unavailable', message: 'Could not verify the key with GitHub. Check the PEM file and retry.' };
  }
  if (!token) {
    return { status: 'unavailable', message: 'Confirm the GitHub App IDs, read permissions, and installation on the repository in your release policy.' };
  }
  const result = await verify(token);
  if (result.status === 'connected') await kvs.setSecret(bindingKey(projectId, repositoryId), app);
  return { ...result, provider: 'github' };
}
