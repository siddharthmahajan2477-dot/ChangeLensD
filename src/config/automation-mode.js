export const automationActions = Object.freeze({
  assignOwners: 'Assign default owners from service rules',
  createSubtasks: 'Create subtasks from service rules',
  jiraIntake: 'Record configured Jira intake events',
  duplicateReview: 'Flag possible duplicates on new issues',
  emailIntake: 'Process inbound Postmark mail and verified replies',
  pullRequestLinks: 'Link Bitbucket pull requests from signed events',
  reminders: 'Run opted-in reminders and scheduled escalations',
  exceptionFollowup: 'Notify subscribed owners when exceptions are due',
  aiCommentDrafts: 'Accept comment drafts from authorized AI clients'
});

const keys = Object.keys(automationActions);
const toggles = enabled => Object.fromEntries(keys.map(key => [key, enabled]));

export function validateAutomationSettings(value) {
  if (!['manual', 'automated', 'custom'].includes(value?.mode) ||
      !value.custom || typeof value.custom !== 'object' || Array.isArray(value.custom) ||
      Object.keys(value.custom).length !== keys.length ||
      !keys.every(key => Object.hasOwn(value.custom, key) && typeof value.custom[key] === 'boolean')) {
    throw new Error('Choose a mode and valid automation options.');
  }
  return { mode: value.mode, custom: Object.fromEntries(keys.map(key => [key, value.custom[key]])) };
}

export function automationSettings(saved) {
  if (saved == null) return { mode: 'custom', custom: toggles(true), inherited: true };
  try { return { ...validateAutomationSettings(saved), inherited: false }; }
  catch { return { mode: 'manual', custom: toggles(false), inherited: false }; }
}

export function automationEnabled(settings, action) {
  if (!Object.hasOwn(automationActions, action)) return false;
  return settings.mode === 'automated' || (settings.mode === 'custom' && settings.custom[action] === true);
}
