import api, { route } from '@forge/api';
import { lookupExistingIssue } from './existing-issue.js';
export async function lookupReportedIssue({payload,context}) {
  const projectId = context?.extension?.project?.id;
  return lookupExistingIssue({issueKey:payload?.issueKey,projectId}, {
    requestIssue: (issueKey) => api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=project,summary,status,assignee,created,attachment`, {headers:{Accept:'application/json'}})
  });
}
