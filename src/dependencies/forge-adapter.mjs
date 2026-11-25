import api, { route } from '@forge/api';
import { discoverLinkedCandidates } from './discovery.mjs';

/** Invoke only from an interactive resolver with trusted Forge issue context. */
export async function discoverForCurrentIssue({ context }) {
  const rootKey = context?.extension?.issue?.key;
  if (!rootKey || !context?.accountId) throw new Error('Open this action as a signed-in user on a Jira issue.');
  return discoverLinkedCandidates({
    rootKey,
    fetchIssue: async (key) => {
      // route safely handles input; asUser enforces the user's Jira visibility.
      const response = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=summary,status,assignee,issuelinks`, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`Jira issue access failed (HTTP ${response.status}).`);
      return response.json();
    },
  });
}
