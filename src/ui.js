import {invoke} from './navigation/request-client.js';
import { router, view, NavigationTarget } from '@forge/bridge';
import { mountIntakeSettings } from './mail-intake/ui.js';
import { mountExistingIssueLookup } from './intake/existing-issue-ui.js';
import { mountSelfReminders } from './reminders/ui.js';
import { mountActivity } from './dashboard/activity-ui.js';
import { mountWorkflowSettings } from './config/workflow-ui.js';
import { mountProjectWorkflow } from './workflow-panels.js';
import { mountReleaseSetup } from './release/ui.js';
import { mountConnectionGuide, mountThemedWorkspace, wrapRange } from './navigation/workspace.js';
import './navigation/workspace.css';
import { mountWorkspaceDraft } from './navigation/drafts.js';
const themeReady = view.theme.enable().catch(() => {});
const form = document.querySelector('#intake');
const select = form.elements.issueType;
const priority = form.elements.priority;
const assignee = form.elements.assignee;
const due = form.elements.deadline;
const button = document.querySelector('#submit');
const find = document.querySelector('#find-owner');
const query = document.querySelector('#owner-query');
const message = document.querySelector('#message');
const ownerNote = document.querySelector('#owner-note');
const createdIssue = document.querySelector('#created-issue');
const referenceLabel = document.createElement('label');
referenceLabel.textContent = 'Cross-channel change ID (optional)';
const changeId = document.createElement('input');
changeId.name = 'changeReference';
changeId.maxLength = 64;
changeId.placeholder = 'Enter a shared change ID';
referenceLabel.append(changeId);
form.elements.summary.closest('label').after(referenceLabel);
let locked = false;
let reviewedDuplicates = null;
changeId.addEventListener('input', () => {
  reviewedDuplicates = null;
  createdIssue.replaceChildren();
});
let fieldsLoaded = false;
let generation = 0;
const draftFields = ['summary', 'service', 'reason', 'evidence', 'changeReference'];
const intakeDraft = mountWorkspaceDraft(form, {
  getContext: view.getContext, name: 'change-report',
  canRestore: () => fieldsLoaded && !locked,
  read: () => Object.fromEntries(draftFields.map(name => [name, form.elements.namedItem(name)?.value ?? ''])),
  restore: payload => {
    for (const name of draftFields) {
      const field = form.elements.namedItem(name);
      if (!field || typeof payload?.[name] !== 'string') continue;
      field.value = payload[name].slice(0, field.maxLength > 0 ? field.maxLength : 4000);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
});
async function loadFields() {
  const current = ++generation;
  fieldsLoaded = false; button.disabled = true;
  due.disabled = true; priority.disabled = true; query.disabled = true; find.disabled = true; assignee.disabled = true;
  due.value = ''; query.value = ''; assignee.replaceChildren(new Option('No owner selected', ''));
  priority.replaceChildren(new Option('Loading options…', ''));
  message.textContent = 'Loading Jira field options…';
  try {
    const fields = await invoke('getFields', { issueType: select.value });
    if (current !== generation) return;
    due.disabled = !fields.dueDateAvailable;
    document.querySelector('#due-note').textContent = fields.dueDateAvailable ? 'Saved as Jira due date.' : 'Due date is not available on this Jira create screen.';
    priority.replaceChildren(new Option(fields.priorities.length ? 'Choose a priority' : 'Jira project default', ''));
    for (const item of fields.priorities) priority.add(new Option(item.name, item.id));
    priority.disabled = !fields.priorities.length;
    priority.required = fields.priorities.length > 0;
    document.querySelector('#priority-note').textContent = fields.priorities.length ? 'Select the priority for this change.' : 'Jira will choose its project default; check the issue after creation.';
    query.disabled = !fields.assigneeAvailable; find.disabled = !fields.assigneeAvailable;
    ownerNote.textContent = fields.assigneeAvailable ? 'Search and select an owner, or Jira may use its default assignee.' : 'Assignee is unavailable on this Jira create screen; Jira may use its default.';
    fieldsLoaded = true; button.disabled = false; message.textContent = '';
  } catch (error) { if (current === generation) message.textContent = `Could not load Jira fields: ${error.message || 'Check your Jira access.'}`; }
}
async function setup() {
  try {
    const result = await invoke('getSetup');
    document.querySelector('#project').textContent = `Jira project: ${result.projectKey}`;
    select.replaceChildren();
    for (const type of result.issueTypes) select.add(new Option(type.name, type.id));
    if (!result.issueTypes.length) throw new Error('No available issue types. Check your Jira project permissions.');
    select.disabled = false; await loadFields();
  } catch (error) { message.textContent = `Setup could not be completed: ${error.message || 'Please check your Jira access.'}`; }
}
select.addEventListener('change', loadFields);
find.addEventListener('click', async () => {
  const value = query.value.trim();
  assignee.replaceChildren(new Option('No owner selected', '')); assignee.disabled = true;
  if (value.length < 2) { ownerNote.textContent = 'Enter at least 2 characters to search.'; return; }
  const current = generation;
  find.disabled = true; ownerNote.textContent = 'Searching Jira…';
  try {
    const users = await invoke('searchAssignees', { query: value });
    if (current !== generation || query.value.trim() !== value) return;
    for (const user of users) assignee.add(new Option(user.displayName, user.accountId));
    assignee.disabled = users.length === 0;
    ownerNote.textContent = users.length ? 'Select an owner from the results. Results may be limited.' : 'No assignable users found; try a different name or check permissions.';
  } catch (error) { if (current === generation) ownerNote.textContent = `Owner search failed: ${error.message || 'Check permissions.'}`; }
  finally { if (current === generation) find.disabled = false; }
});
query.addEventListener('input', () => { assignee.replaceChildren(new Option('No owner selected', '')); assignee.disabled = true; ownerNote.textContent = 'Search again and choose an owner for this name.'; });
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (locked || !fieldsLoaded || !form.reportValidity()) return;
  locked = true; button.disabled = true; select.disabled = true; find.disabled = true;
  message.textContent = 'Submitting to Jira…'; createdIssue.replaceChildren();
  const payload = Object.fromEntries(new FormData(form).entries());
  payload.issueType = select.value;
  if (reviewedDuplicates) payload.duplicateReview = reviewedDuplicates;
  payload.deadline ??= ''; payload.priority ??= ''; payload.assignee ??= '';
  try {
    const result = await invoke('submitChange', payload);
    if (result.status === 'created') {
      reviewedDuplicates = null;
      const issueKey = result.issueKey;
      form.reset(); intakeDraft.clear(); locked = false; select.disabled = false; await loadFields();
      const tasks = result.tasks ?? [];
      const created = tasks.filter(task => task.status === 'created').map(task => task.key);
      const unconfirmed = tasks.filter(task => task.status !== 'created').map(task => task.summary);
      message.textContent = `Created Jira issue ${issueKey}.` +
        (created.length ? ` Created subtasks: ${created.join(', ')}.` : '') +
        (unconfirmed.length ? ` Check Jira for these unconfirmed subtasks: ${unconfirmed.join(', ')}.` : '');
      const open = document.createElement('button'); open.type = 'button'; open.className = 'issue-link'; open.textContent = `Open ${issueKey} in Jira`;
      open.addEventListener('click', () => router.open(`/browse/${encodeURIComponent(issueKey)}`).catch(() => { message.textContent = 'Could not open the created issue in Jira.'; }));
      createdIssue.replaceChildren(open);
      void refreshIssues();
    }
    else if (result.status === 'review-duplicates') {
      const list = document.createElement('ul');
      for (const match of result.matches) {
        const row = document.createElement('li');
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'issue-link';
        link.textContent = `${match.key} — ${match.summary} (${match.channel})`;
        link.addEventListener('click', () => router.open(`/browse/${encodeURIComponent(match.key)}`).catch(() => { message.textContent = 'Could not open the Jira issue.'; }));
        row.append(link); list.append(row);
      }
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.textContent = 'Create a separate issue';
      confirm.addEventListener('click', () => {
        reviewedDuplicates = result.fingerprint;
        form.requestSubmit();
      });
      createdIssue.append(list, confirm);
      message.textContent = 'Review these matching Jira issues before creating a separate one.';
      locked = false; button.disabled = false; select.disabled = false; find.disabled = query.disabled;
    }
    else if (result.status === 'rejected') { message.textContent = result.message; locked = false; button.disabled = false; select.disabled = false; find.disabled = query.disabled; }
    else { message.textContent = result.message; }
  } catch { message.textContent = 'Could not confirm the result. Check Jira before reloading or submitting again.'; }
});
async function refreshIssues() {
  const list = document.querySelector('#issues');
  const status = document.querySelector('#issues-message');
  const refresh = document.querySelector('#refresh-issues');
  refresh.disabled = true; status.textContent = 'Loading Jira work items…'; list.replaceChildren();
  try {
    const result = await invoke('getRecentIssues');
    for (const issue of result.issues) {
      const li = document.createElement('li');
      const link = document.createElement('button'); link.type = 'button'; link.className = 'issue-link';
      link.textContent = `${issue.key} — ${issue.summary}`;
      link.addEventListener('click', () => router.open(`/browse/${encodeURIComponent(issue.key)}`).catch(() => { status.textContent = 'Could not open the Jira issue.'; }));
      const detail = document.createElement('p'); detail.textContent = `Status: ${issue.status} · Owner: ${issue.assignee} · Priority: ${issue.priority} · Due: ${issue.dueDate}`;
      li.append(link, detail); list.append(li);
    }
    status.textContent = result.issues.length ? (result.hasMore ? 'Showing up to 20; more items exist.' : `Showing ${result.issues.length} work item(s).`) : 'No visible work items found.';
  } catch (error) { status.textContent = `Could not load work items: ${error.message || 'Check Jira access.'}`; }
  finally { refresh.disabled = false; }
}
document.querySelector('#refresh-issues').addEventListener('click', refreshIssues);
setup();
refreshIssues();
const activitySection = document.createElement('section');
activitySection.id = 'jira-activity';
activitySection.className = 'work-overview';
document.querySelector('#recent-heading').parentElement.after(activitySection);
mountActivity(activitySection, invoke, router);
mountWorkflowSettings(activitySection, invoke);
mountProjectWorkflow(document.querySelector('#intake-settings'), invoke, router);
mountReleaseSetup(activitySection, invoke);

const duplicateButton = document.querySelector('#check-duplicates');
const duplicateMessage = document.querySelector('#duplicates-message');
const duplicateResults = document.querySelector('#duplicate-results');
duplicateButton.addEventListener('click', async () => {
  const summary = form.elements.summary.value.trim();
  duplicateResults.replaceChildren();
  if (!summary) { duplicateMessage.textContent = 'Enter a summary first.'; return; }
  duplicateButton.disabled = true; duplicateMessage.textContent = 'Checking recent Jira work…';
  try {
    const result = await invoke('findPossibleDuplicates', { summary });
    if (form.elements.summary.value.trim() !== summary) return;
    for (const match of result.matches) {
      const li = document.createElement('li'); const link = document.createElement('button');
      link.type = 'button'; link.className = 'issue-link'; link.textContent = `${match.key} — ${match.summary} (${match.status})`;
      link.addEventListener('click', () => router.open(`/browse/${encodeURIComponent(match.key)}`).catch(() => { duplicateMessage.textContent = 'Could not open Jira issue.'; }));
      li.append(link); duplicateResults.append(li);
    }
    duplicateMessage.textContent = `${result.matches.length} exact-summary match(es) in ${result.scanned} recently updated visible issues. ${result.hasMore ? 'Older issues were not checked. ' : ''}This is not a complete duplicate check; review matches before creating.`;
  } catch (error) { duplicateMessage.textContent = `Check unavailable: ${error.message || 'Check Jira access.'} No conclusion can be drawn.`; }
  finally { duplicateButton.disabled = false; }
});
form.elements.summary.addEventListener('input', () => {
  reviewedDuplicates = null;
  createdIssue.replaceChildren();
  duplicateResults.replaceChildren();
  duplicateMessage.textContent = 'Summary changed. Run the optional recent-work check again; it cannot guarantee duplicates are absent.';
});

const templateInput = document.querySelector('#template-checks');
const templateMessage = document.querySelector('#template-message');
const templateSave = document.querySelector('#save-template');
async function loadTemplate() {
  templateSave.disabled = true; templateMessage.textContent = 'Loading project template…';
  try {
    const template = await invoke('getChecklistTemplate');
    templateInput.value = template.checks.join('\n');
    templateMessage.textContent = template.configured ? 'Project template loaded. Saving replaces the current template.' : 'No project template found.';
    templateSave.disabled = false;
  } catch (error) { templateMessage.textContent = `Could not load project template: ${error.message || 'Check Jira access.'}`; }
}
templateSave.addEventListener('click', async () => {
  const lines = templateInput.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  templateSave.disabled = true; templateMessage.textContent = 'Saving project template…';
  try {
    const result = await invoke('saveChecklistTemplate', { checks: lines });
    templateMessage.textContent = result.status === 'saved' ? 'Project template saved. Open or refresh an issue panel to use it.' : result.message;
  } catch (error) { templateMessage.textContent = `Could not confirm save: ${error.message || 'Check project access.'} Reload to verify.`; }
  finally { templateSave.disabled = false; }
});
loadTemplate();

mountExistingIssueLookup(document.querySelector('#existing-issue-lookup'), invoke, router);

mountIntakeSettings(document.querySelector('#intake-settings'), invoke);
const reminderSection = document.createElement('section');
reminderSection.id = 'personal-reminders';
reminderSection.className = 'work-overview';
document.querySelector('#intake-settings').after(reminderSection);
mountSelfReminders(reminderSection, invoke);

const main = document.querySelector('main');
document.querySelector('#recent-heading').closest('section').id = 'recent-jira-work';
templateInput.closest('section').id = 'checklist-template';
wrapRange('change-report', form.previousElementSibling, createdIssue.nextElementSibling);
mountConnectionGuide(main);
void mountThemedWorkspace(themeReady, {
  main,
  surface: 'project',
  getContext: view.getContext,
  getInitialFeature: async () => new URLSearchParams((await view.createHistory()).location.search).get('feature'),
  getShareLink: async featureName => {
    const projectKey = (await view.getContext()).extension?.project?.key;
    if (!projectKey) return null;
    return router.getUrl({ target: NavigationTarget.Module, moduleKey: 'changelens-project-page',
      projectKey, path: `/?feature=${encodeURIComponent(featureName)}` });
  },
  invoke,
  openIssue: issueKey => router.open({ target: NavigationTarget.Issue, issueKey }),
  otherSurface: () => {
    const lookup = document.querySelector('#existing-issue-lookup');
    const disclosure = lookup.closest('details');
    if (disclosure) disclosure.open = true;
    lookup.scrollIntoView({ block: 'start' });
    lookup.querySelector('input')?.focus({ preventScroll: true });
  }
});
