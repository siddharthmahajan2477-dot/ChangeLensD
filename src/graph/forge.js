import api, { route } from '@forge/api';
import { readLinkedPullRequests } from './core.js';

export async function getGraphPullRequests({ context }) {
  return readLinkedPullRequests(context, {
    readIssue: (issueKey) => api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`, { headers: { Accept: 'application/json' } }),
    queryGraph: async (query, variables) => {
      const response = await api.asUser().requestTeamworkGraph(query, variables, 'ChangeLens_LinkedPullRequests');
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) return { errors: [{ extensions: { code: 'FORBIDDEN' } }] };
        throw new Error('Graph request failed.');
      }
      return response.json();
    }
  });
}
