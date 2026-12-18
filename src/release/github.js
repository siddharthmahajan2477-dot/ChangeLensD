import api from '@forge/api';
import { kvs } from '@forge/kvs';
import { savedGitHubAppToken } from './github-app.js';
import { assessGitHubEvidence } from './github-assessment.js';

export function githubRepositoryPath(policy) {
  return '/repos/' + policy.workspace + '/' + policy.repository;
}

function credentialKey(projectId, policy) {
  return 'cl-github-credential:' + projectId + ':' + policy.githubRepoId;
}

function usableToken(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{8,512}$/.test(token);
}

export async function githubCredential(projectId, policy, token) {
  if (!usableToken(token)) return { status: 'unavailable', message: 'Enter a valid GitHub repository token.' };
  const result = await checkGitHubConnection(githubFetch(token), policy);
  if (result.status !== 'connected') return result;
  await kvs.setSecret(credentialKey(projectId, policy), { token });
  return { ...result, provider: 'github' };
}

export async function githubClient(installationId, projectId, policy) {
  const appToken = await savedGitHubAppToken(projectId, policy.githubRepoId);
  if (appToken !== undefined) return typeof appToken === 'string' && /^[!-~]+$/.test(appToken) ? githubFetch(appToken) : null;
  const saved = await kvs.getSecret(credentialKey(projectId, policy));
  if (usableToken(saved?.token)) return githubFetch(saved.token);
  let token;
  try {
    const credentials = JSON.parse(process.env.CL_GITHUB_REPOSITORY_TOKENS || '{}');
    token = credentials[installationId + '/' + projectId + '/' + policy.githubRepoId];
  } catch {
    return null;
  }
  return usableToken(token) ? githubFetch(token) : null;
}

export function githubFetch(token) {
  return async path => {
    try {
      const response = await api.fetch('https://api.github.com' + path, {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + token,
          'X-GitHub-Api-Version': '2022-11-28'
        }
      });
      return { status: response.status, data: response.ok ? await response.json() : null };
    } catch {
      return { status: 'unavailable', data: null };
    }
  };
}

export async function checkGitHubConnection(fetch, policy) {
  if (!fetch) return { status: 'unavailable', message: 'Verify your GitHub App in Connections.' };
  const path = githubRepositoryPath(policy);
  const [repo, branch, workflow] = await Promise.all([
    fetch(path), fetch(path + '/branches/' + encodeURIComponent(policy.branch)), fetch(path + '/actions/workflows/' + policy.selector)
  ]);
  if (String(repo.data?.id) !== policy.githubRepoId || branch.data?.name !== policy.branch ||
      String(workflow.data?.id) !== policy.selector || workflow.data?.state !== 'active') {
    return { status: 'unavailable', reason: [repo, branch, workflow].some(item => [401, 403].includes(item.status)) ? 'access-denied' : 'check-required',
      message: 'Check the GitHub repository ID, branch and active workflow ID, and confirm repository read access.' };
  }
  return { status: 'connected', message: 'GitHub repository, branch and workflow access verified.' };
}

export async function readGitHubEvidence(fetch, policy, target, issueKey, now = Date.now()) {
  const unavailable = message => ({ status: 'unknown', provider: 'github', reasons: [message] });
  if (!fetch) return unavailable('Verify your GitHub App in Connections.');
  const path = githubRepositoryPath(policy);
  const runPath = path + '/actions/runs/' + target.runId;
  const [branch, run, pull] = await Promise.all([
    fetch(path + '/branches/' + encodeURIComponent(policy.branch)),
    fetch(runPath),
    target.pullRequest ? fetch(path + '/pulls/' + target.pullRequest) : null
  ]);
  if (!branch.data || !run.data || (pull && !pull.data)) return unavailable('GitHub evidence is unavailable. Check the configured repository access, branch, run ID and pull request.');
  const attempt = run.data.run_attempt;
  if (!Number.isSafeInteger(attempt) || attempt < 1) return unavailable('The current GitHub workflow attempt could not be verified.');

  // Reading jobs by attempt prevents a successful result from a previous rerun from being used.
  const jobs = await fetch(runPath + '/attempts/' + attempt + '/jobs?per_page=100');
  return assessGitHubEvidence({ policy, target, issueKey, branch: branch.data, run: run.data, jobs: jobs.data, pull: pull?.data, now });
}
