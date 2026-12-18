import {canAutomate} from '../config/automation-forge.js';
import {permitsIntake} from '../backend/project-grant.js';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { crossChannelCandidates } from './duplicates.js';
import { indexDuplicateIssue, indexedDuplicateIds, referenceFromLabels } from './duplicate-index.js';

const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
const validId = value => /^\d{1,20}$/.test(String(value ?? ''));
const flagKey = issueId => `cl-duplicate-review:${issueId}`;

export async function scanProjectDuplicates(client, projectId, summary, excludeKey, reference = '') {
  if (!validId(projectId)) throw new Error('Invalid Jira project.');
  const response = await client.requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST', headers,
    body: JSON.stringify({
      jql: `project = ${projectId} ORDER BY created DESC`,
      fields: ['summary', 'status', 'labels'], maxResults: 100
    })
  });
  if (!response.ok) throw new Error('Could not search Jira for duplicate candidates.');
  const data = await response.json();
  if (!Array.isArray(data.issues)) throw new Error('Jira returned an invalid search response.');
  const candidates = new Map(data.issues.map(issue => [issue?.key, issue]));
  const index = await indexedDuplicateIds(projectId, summary, reference);
  let lookupPartial = false;
  await Promise.all(index.ids.map(async id => {
    try {
      const reply = await client.requestJira(route`/rest/api/3/issue/${id}?fields=summary,status,labels,project`, { headers });
      if ([403, 404].includes(reply.status)) return;
      if (!reply.ok) { lookupPartial = true; return; }
      const issue = await reply.json();
      if (String(issue.fields?.project?.id) === String(projectId)) candidates.set(issue.key, issue);
    } catch { lookupPartial = true; }
  }));
  return crossChannelCandidates(summary, { ...data, issues: [...candidates.values()], isLast: data.isLast === true && !index.partial && !lookupPartial }, excludeKey, reference);
}

export async function getIssueDuplicateReview({ context }) {
  const id = context?.extension?.issue?.id;
  if (!validId(id)) throw new Error('Open ChangeLens on a Jira issue.');
  const user = api.asUser();
  const response = await user.requestJira(route`/rest/api/3/issue/${id}?fields=summary,project,labels`);
  if (!response.ok) throw new Error('Could not read the Jira issue.');
  const issue = await response.json();
  if (typeof issue.fields?.summary !== 'string') throw new Error('The issue summary is unavailable.');
  const result = await scanProjectDuplicates(user, issue.fields.project?.id, issue.fields.summary, issue.key, referenceFromLabels(issue.fields.labels));
  const flagged = result.matches.length > 0 && (await kvs.get(flagKey(id)))?.state === 'needs-review';
  return { ...result, flagged };
}

export async function flagCreatedIssue(event) {
  if (event?.eventType !== 'avi:jira:created:issue' || !validId(event.issue?.id)) return;
  const app = api.asApp();
  const id = String(event.issue.id);
  const issueResponse = await app.requestJira(route`/rest/api/3/issue/${id}?fields=summary,project,issuetype,labels`);
  if (!issueResponse.ok) return;
  const issue = await issueResponse.json();
  const projectId = issue.fields?.project?.id;
  if (!validId(projectId) || typeof issue.fields?.summary !== 'string' || !await canAutomate(projectId, 'duplicateReview')) return;
  const setting = await app.requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-intake-event-v1`);
  if (!setting.ok) return;
  const rule = (await setting.json()).value;
  if (rule?.enabled !== true || rule.scope !== 'all-created-in-project' ||
      !Array.isArray(rule.issueTypeIds) || !rule.issueTypeIds.includes(issue.fields?.issuetype?.id)) return;
  if (!await permitsIntake(projectId, rule)) return;
  const reference = referenceFromLabels(issue.fields.labels);
  await indexDuplicateIssue(projectId, id, issue.fields.summary, reference);
  const { matches } = await scanProjectDuplicates(app, projectId, issue.fields.summary, issue.key, reference);
  // Store only the review marker. The issue view always searches again as its current user.
  if (matches.length) await kvs.set(flagKey(id), { state: 'needs-review' }, { ttl: { unit: 'DAYS', value: 30 } });
}
