import api, { route } from '@forge/api';
import { getIssueContext } from './rovo/context-core.js';

// Action inputs may be model-generated. They are never used to choose or impersonate a user.
// asUser binds the Jira request to the invoking user and Jira applies issue permissions.
export async function issueContext(payload) {
  return getIssueContext(payload, (issueKey) => api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,status,assignee,priority,duedate,updated,issuelinks,subtasks`,
    { headers: { Accept: 'application/json' } }
  ));
}

