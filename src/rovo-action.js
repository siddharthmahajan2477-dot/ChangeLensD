import {readVerdicts} from './release/read-verdicts.js';
import api, { route } from '@forge/api';
import { getIssueContext } from './rovo/context-core.js';

// Action inputs may be model-generated. They are never used to choose or impersonate a user.
// asUser binds the Jira request to the invoking user and Jira applies issue permissions.
export async function issueContext(payload, context = {}) {
  let scope;
  const summary = await getIssueContext(payload, async (issueKey) => {
    const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=project,summary,status,assignee,priority,duedate,updated,issuelinks,subtasks`,
    { headers: { Accept: 'application/json' } }
    );
    if(!response.ok) return response;
    const issue=await response.json();
    scope={cloudId:context?.cloudId,extension:{project:{id:issue.fields?.project?.id},issue:{id:String(issue.id),key:issue.key}}};
    return {ok:true,json:async()=>issue};
  });
  if(!summary.ok) return summary;
  try {
    if(!scope.extension.project.id) throw Error('Missing project context');
    const {status,criteria}=await readVerdicts({context:scope,payload:{}});
    return {...summary,criteriaStatus:status,criteria};
  } catch {return {...summary,criteriaStatus:'unavailable',criteria:[]};}
}

