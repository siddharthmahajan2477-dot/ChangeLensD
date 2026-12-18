import api, { route } from '@forge/api';
import { validateWorkflow } from './workflow.js';

export async function loadWorkflow(projectId) {
  const response = await api.asUser().requestJira(route`/rest/api/3/project/${projectId}/properties/changelens-workflow-v1`, { headers: { Accept: 'application/json' } });
  if (response.status === 404) return { rules: [], approvers: [] };
  if (!response.ok) throw new Error('Could not read project workflow settings.');
  return validateWorkflow((await response.json()).value);
}
