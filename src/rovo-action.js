import {loadChecklist,readVerdicts} from './release/read-verdicts.js';
import {incidentProofStatus} from './release/proof-status.js';
import {getReleaseReadiness} from './release/forge.js';
import {loadWorkflow} from './config/workflow-forge.js';
import {releaseBlockers, jiraBlockerSource} from './rovo/release-blockers.js';
import api, { route } from '@forge/api';
import { getIssueContext } from './rovo/context-core.js';
import { aiProjectPolicy } from './rovo/ai-actions-forge.js';
import { getReleaseOutcomes } from './release/outcomes-forge.js';

// Action inputs may be model-generated. They are never used to choose or impersonate a user.
// asUser binds the Jira request to the invoking user and Jira applies issue permissions.
export async function issueContext(payload, context = {}) {
  let scope, issueSource;
  let permitted = false;
  const summary = await getIssueContext(payload, async (issueKey) => {
    const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=project,summary,status,assignee,priority,duedate,updated,issuelinks,subtasks`,
    { headers: { Accept: 'application/json' } }
    );
    if(!response.ok) return response;
    const issue=await response.json();
    issueSource = jiraBlockerSource(issue);
    permitted = (await aiProjectPolicy(issue.fields?.project?.id).catch(()=>null))?.read === 'automatic';
    scope={cloudId:context?.cloudId,accountId:context?.accountId,extension:{project:{id:issue.fields?.project?.id},issue:{id:String(issue.id),key:issue.key}}};
    return {ok:true,json:async()=>issue};
  });
  if(!summary.ok) return summary;
  if(!permitted) return {ok:false,message:'AI issue reads are disabled in this Jira project.'};
  if (!scope.extension.project.id) return { ...summary, ...releaseBlockers(null, null, issueSource) };
  const request = { context: scope, payload: {} };
  const verdicts = await readVerdicts(request).catch(() => null);
  let readiness, deploymentEvidence;
  try {
    if (!scope.accountId) {
      const myself = await api.asUser().requestJira(route`/rest/api/3/myself`);
      if (myself.ok) scope.accountId = (await myself.json()).accountId;
    }
    const [outcomes, release] = await Promise.all([
      getReleaseOutcomes(request).catch(() => null),
      getReleaseReadiness(request, loadWorkflow, loadChecklist, { readOnly: true }).catch(() => null)
    ]);
    readiness = release;
    if (!outcomes) throw Error('Recorded deployment coverage is unavailable.');
    deploymentEvidence = {partial:outcomes.partial,rows:outcomes.rows.slice(0,5).map(event=>({
      kind:event.kind,state:event.state,environment:event.subject.environment,at:event.at,
      artifact:event.subject.artifact,approval:event.approval,restored:event.restored,source:event.runUrl
    }))};
  } catch { deploymentEvidence = {status:'unavailable'}; }
  return { ...summary, criteriaStatus:verdicts?.status ?? 'unavailable', criteria:verdicts?.criteria ?? [],
    deploymentEvidence, proofStatus: incidentProofStatus(verdicts?.criteria, verdicts?.maxAgeHours), ...releaseBlockers(readiness, verdicts, issueSource) };
}

