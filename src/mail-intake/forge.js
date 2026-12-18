import {canAutomate} from '../config/automation-forge.js';
import {editSnapshot} from '../backend/edit-catalog.js';
import {acquireLease} from '../backend/storage-lease.js';
import {kvs} from '@forge/kvs';
import {permitsIntake, prepareIntakeGrant, saveIntakeGrant} from '../backend/project-grant.js';
import api, { route } from '@forge/api';
import { processCreatedIssue, validateConfig, stableReceipt } from './core.js';
const headers = { Accept: 'application/json' };
const jsonHeaders = { ...headers, 'Content-Type': 'application/json' };
async function jsonOrMissing(response, operation) {
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${operation} failed with HTTP ${response.status}.`);
  return response.json();
}
// Background trigger requires Jira app permissions. Never print issue contents.
export async function issueCreated(event) {
  return processCreatedIssue(event, {
    readIssue: async (id) => {
      const response = await api.asApp().requestJira(route`/rest/api/3/issue/${id}?fields=project,issuetype`, { headers });
      if (!response.ok) throw new Error(`Issue lookup failed with HTTP ${response.status}.`);
      return response.json();
    },
    readConfig: async (projectId) => {
      if (!await canAutomate(projectId, 'jiraIntake')) return null;
      const response = await api.asApp().requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-intake-event-v1`, { headers });
      const rule = (await jsonOrMissing(response, 'Project settings'))?.value;
      return await permitsIntake(projectId, rule) ? rule : null;
    },
    readReceipt: async (issueId) => {
      const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueId}/properties/changelens-intake-receipt-v1`, { headers });
      return (await jsonOrMissing(response, 'Issue receipt'))?.value ?? null;
    },
    putReceipt: async (issueId, receipt) => {
      const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueId}/properties/changelens-intake-receipt-v1`, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify(receipt) });
      if (!response.ok) throw new Error(`Issue receipt update failed with HTTP ${response.status}.`);
    },
  });
}
// Interactive admin configuration: project identity comes exclusively from Forge context.
// Jira asUser enforces Administer Projects permission on the project property write.
export async function saveIntakeConfig({ payload, context }) {
  const projectId = context?.extension?.project?.id;
  if (typeof projectId !== 'string' || !/^\d{1,20}$/.test(projectId)) throw new Error('Open this page from a Jira project.');
  const rule = validateConfig(payload);
  const lease = 'cl-system:intake:' + projectId + ':writer';
  await acquireLease(lease);
  try {
    const previous=await getIntakeConfig({context});
    await prepareIntakeGrant(projectId, rule);
    const response = await api.asUser().requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-intake-event-v1`, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify(rule) });
    if (!response.ok) return { status: 'rejected', message: `Jira rejected intake configuration (HTTP ${response.status}). Project administrator permission may be required.` };
    await saveIntakeGrant(projectId, rule);
    return { status: 'saved', [editSnapshot]:{before:previous.config ?? null,after:rule} };
  } finally { await kvs.delete(lease); }
}
export async function getIntakeConfig({ context }) {
  const projectId = context?.extension?.project?.id;
  if (typeof projectId !== 'string' || !/^\d{1,20}$/.test(projectId)) throw new Error('Open this page from a Jira project.');
  const response = await api.asUser().requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-intake-event-v1`, { headers });
  const data = await jsonOrMissing(response, 'Project settings');
  if (!data) return { status: 'not-configured' };
  try { return { status: 'configured', config: validateConfig(data.value) }; }
  catch { return { status: 'invalid', message: 'Project intake configuration is invalid and is not active.' }; }
}
export async function getIntakeReceipt({ context }) {
  const issueId = context?.extension?.issue?.id;
  if (typeof issueId !== 'string' || !/^\d{1,20}$/.test(issueId)) throw new Error('Open the panel on a Jira issue.');
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/properties/changelens-intake-receipt-v1`, { headers });
  const data = await jsonOrMissing(response, 'Issue receipt');
  if (!data) return { status: 'not-recorded' };
  const projectId = context?.extension?.project?.id;
  let expected;
  try { expected = stableReceipt(issueId, projectId); } catch { return { status: 'invalid' }; }
  const value = data.value;
  if (!value || Object.keys(expected).some((key) => value[key] !== expected[key]) || Object.keys(value).length !== Object.keys(expected).length) return { status: 'invalid' };
  return { status: 'recorded', receipt: value };
}
