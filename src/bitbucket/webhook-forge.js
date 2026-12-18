import { canAutomate } from '../config/automation-forge.js';
import api, { getAppContext, route } from '@forge/api';
import { matchSignedPullRequest } from './webhook.js';

export async function associatePullRequest(request) {
  const env = process.env;
  const projectId = env.CL_BITBUCKET_LINK_PROJECT_ID;
  if (!env.CL_BITBUCKET_LINK_INSTALLATION_ID || !/^\d{1,20}$/.test(projectId ?? '') ||
      getAppContext().installationAri.installationId !== env.CL_BITBUCKET_LINK_INSTALLATION_ID) return { outputKey: 'unavailable' };
  const match = matchSignedPullRequest(request, {
    secret: env.CL_BITBUCKET_LINK_SECRET,
    repository: env.CL_BITBUCKET_LINK_REPOSITORY,
    repositoryUuid: env.CL_BITBUCKET_LINK_REPOSITORY_UUID,
    projectKey: env.CL_BITBUCKET_LINK_PROJECT_KEY
  });
  if (match.status !== 'accepted' || !match.keys?.length) return { outputKey: match.status };
  const jira = api.asApp();
  try {
    if (!await canAutomate(projectId, 'pullRequestLinks')) return { outputKey: 'unavailable' };
    for (const key of match.keys) {
      const current = await jira.requestJira(route`/rest/api/3/issue/${key}?fields=project`);
      if ([403, 404].includes(current.status)) continue;
      if (!current.ok) return { outputKey: 'unavailable' };
      const issue = await current.json();
      if (String(issue.fields?.project?.id) !== projectId ||
          !/^\d{1,20}$/.test(String(issue.id ?? '')) || issue.key !== key) continue;
      const response = await jira.requestJira(route`/rest/api/3/issue/${issue.id}/remotelink`, {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          globalId: `changelens.bitbucket=${env.CL_BITBUCKET_LINK_REPOSITORY_UUID.toLowerCase()}:${match.id}`,
          relationship: 'relates to',
          object: { url: match.url, title: `Bitbucket pull request #${match.id}` }
        })
      });
      if (!response.ok) return { outputKey: 'unavailable' };
    }
    return { outputKey: 'accepted' };
  } catch { return { outputKey: 'unavailable' }; }
}
