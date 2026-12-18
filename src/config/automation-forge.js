import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { editSnapshot } from '../backend/edit-catalog.js';
import { automationEnabled, automationSettings, validateAutomationSettings } from './automation-mode.js';

function key(projectId) {
  if (!/^\d{1,20}$/.test(String(projectId))) throw Error('Open ChangeLens in a Jira project.');
  return 'cl-project-automation:' + projectId;
}

export async function projectAutomation(projectId) {
  return automationSettings(await kvs.get(key(projectId)));
}

export async function canAutomate(projectId, action) {
  return automationEnabled(await projectAutomation(projectId), action);
}

export async function getAutomationSettings({ context }) {
  const projectId = context.extension.project.id;
  const [settings, response] = await Promise.all([
    projectAutomation(projectId),
    api.asUser().requestJira(route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=ADMINISTER_PROJECTS`)
  ]);
  const canManage = response.ok && (await response.json()).permissions?.ADMINISTER_PROJECTS?.havePermission === true;
  return { ...settings, canManage };
}

export async function saveAutomationSettings({ context, payload }) {
  const projectId = context.extension.project.id;
  const settings = validateAutomationSettings(payload);
  const previous = await projectAutomation(projectId);
  await kvs.set(key(projectId), settings);
  return { saved: true, ...settings, [editSnapshot]: { before: previous, after: settings } };
}
