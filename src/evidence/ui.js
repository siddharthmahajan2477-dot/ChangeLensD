import { setDisplayText, checkTitle } from '../navigation/display-values.js';
import {openPublicUrl,publicUrl} from '../navigation/dom-utils.js';
import {invoke} from '../navigation/request-client.js';
import { router, view, NavigationTarget } from '@forge/bridge';
import { mountIntakeReceipt } from '../mail-intake/ui.js';
import { mountConfluenceReader } from '../confluence/ui.js';
import { mountBitbucket } from '../bitbucket/ui.js';
import { mountIssueWorkflow } from '../workflow-panels.js';
import { mountReleaseReadiness } from '../release/ui.js';
import { mountDuplicateReview } from '../intake/duplicate-review-ui.js';
import { mountGraphPullRequests } from '../graph/ui.js';
import { mountOwnerAcknowledgement } from '../actions/acknowledgement-ui.js';
import { operationalReviewPanel } from './operational-review-ui.js';
import { mountConnectionGuide, mountThemedWorkspace, wrapRange } from '../navigation/workspace.js';
import '../navigation/workspace.css';
import { mountWorkspaceDraft } from '../navigation/drafts.js';

const themeReady = view.theme.enable().catch(() => {});
mountOwnerAcknowledgement(document.querySelector('#issue-context'), invoke);
function appendCommentLink(output, commentId) {
  if (!/^\d+$/.test(String(commentId ?? ''))) return;
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'workspace-secondary';
  link.textContent = 'View Jira comment';
  link.addEventListener('click', async () => {
    try {
      const key = (await view.getContext()).extension?.issue?.key;
      if (!key) throw new Error('Issue key unavailable');
      await router.open(`/browse/${encodeURIComponent(key)}?focusedCommentId=${encodeURIComponent(commentId)}`);
    } catch { link.textContent = 'Could not open comment. Try again'; }
  });
  output.append(' ', link);
}

function mountEvidencePicker(row, reference) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'workspace-secondary';
  button.textContent = 'Choose linked evidence';
  const picker = document.createElement('div');
  picker.hidden = true;
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const label = document.createElement('label');
  label.textContent = 'Evidence source';
  const choices = document.createElement('select');
  label.append(choices);
  const use = document.createElement('button');
  use.type = 'button';
  use.textContent = 'Use selected reference';
  use.className = 'workspace-secondary';
  use.addEventListener('click', () => {
    if (!choices.value) return;
    reference.value = choices.value.slice(0, reference.maxLength);
    picker.hidden = true;
    reference.focus();
    reference.dispatchEvent(new Event('input', { bubbles: true }));
  });
  picker.append(status, label, use);
  button.addEventListener('click', async () => {
    if (!picker.hidden) { picker.hidden = true; return; }
    picker.hidden = false;
    button.disabled = true;
    use.disabled = true;
    choices.replaceChildren(new Option('Choose a Jira attachment or link', ''));
    status.textContent = 'Loading evidence sources…';
    try {
      const [links, attachments] = await Promise.allSettled([invoke('getRemoteLinks'), invoke('getEvidenceAttachments')]);
      if (links.status === 'fulfilled') for (const link of links.value) {
        if (link.url) choices.add(new Option(link.title, link.url));
      }
      if (attachments.status === 'fulfilled') for (const item of attachments.value.items) {
        choices.add(new Option('Jira attachment · ' + item.name, 'Jira attachment: ' + item.name));
      }
      const partial = links.status === 'rejected' || attachments.status === 'rejected' || attachments.value?.available === false;
      use.disabled = choices.options.length < 2;
      status.textContent = use.disabled ? (partial ? 'Some sources could not be loaded.' : 'No linked sources found.') :
        (partial ? 'Some sources could not be loaded.' : 'Choose a source to fill the evidence reference.');
    } catch { status.textContent = 'Could not load evidence sources.'; }
    finally { button.disabled = false; }
  });
  row.append(button, picker);
}

const form = document.querySelector('#report');
for (const [name, text] of [
  ['revision', 'Tested code revision (optional)'],
  ['environment', 'Test environment (optional)']
]) {
  const label = document.createElement('label');
  label.textContent = text;
  const input = document.createElement('input');
  input.name = name;
  input.maxLength = 120;
  label.append(input);
  form.querySelector('button[type="submit"]').before(label);
}
const message = document.querySelector('#message');
const save = document.querySelector('#save');
let locked = false;
async function refresh() {
  const list = document.querySelector('#reports'); const text = document.querySelector('#list-message');
  const refreshButton = document.querySelector('#refresh'); refreshButton.disabled = true; text.textContent = 'Loading reports…'; list.replaceChildren();
  try {
    const result = await invoke('getEvidenceReports');
    for (const report of result.reports) {
      const item = document.createElement('li'); const author = document.createElement('strong'); const body = document.createElement('pre');
      setDisplayText(author, `${report.author} · ${report.created || 'time unavailable'}${report.updated && report.updated !== report.created ? ' · edited' : ''}`);
      body.textContent = report.text; item.append(author, body); list.append(item);
    }
    const truncated = result.total !== null && result.total > result.scanned;
    text.textContent = `${result.reports.length} matching report(s) in ${result.scanned} recent visible comments.${truncated ? ' Older comments were not scanned.' : ''}`;
  } catch (error) { text.textContent = `Could not load reports: ${error.message || 'Check Jira access.'}`; }
  finally { refreshButton.disabled = false; }
}
form.addEventListener('submit', async (event) => {
  event.preventDefault(); if (locked || !form.reportValidity()) return;
  locked = true; save.disabled = true; message.textContent = 'Saving Jira comment…';
  try {
    const result = await invoke('addEvidenceReport', Object.fromEntries(new FormData(form).entries()));
    message.textContent = result.status === 'saved' ? 'Report saved as a Jira comment. This result is team-reported.' : result.message;
    if (result.status === 'saved') { appendCommentLink(message, result.commentId); form.reset(); locked = false; save.disabled = false; await refresh(); }
    else if (result.status === 'rejected') { locked = false; save.disabled = false; }
  } catch { message.textContent = 'Could not confirm the result. Check Jira comments before retrying.'; }
});
document.querySelector('#refresh').addEventListener('click', refresh);
refresh();

const checks = document.querySelector('#checks');
const checklistForm = document.querySelector('#checklist');
const decisionForm = document.querySelector('#decision');
const decisionInfo = decisionForm.previousElementSibling;
if (decisionInfo?.tagName === 'P') {
  decisionInfo.textContent = 'When a release policy is configured, use Release Readiness for approval. Hold and Needs review are saved to Jira.';
}
function contextField(name, caption, value = '') {
  const label = document.createElement('label');
  label.textContent = caption;
  const input = document.createElement('input');
  input.name = name;
  input.maxLength = 120;
  input.value = value;
  label.append(input);
  return label;
}
checklistForm.prepend(
  contextField('targetRevision', 'Release target revision (optional)'),
  contextField('targetEnvironment', 'Release target environment (optional)')
);
let checklistBase = null;
let checklistReady = false;
function addCheck(initialName = '', initialStatus = '', initialReference = '', initialRevision = '', initialEnvironment = '') {
  if (checks.children.length >= 20) return;
  const row = document.createElement('div'); row.className = 'check-row';
  const nameLabel = document.createElement('label'); nameLabel.textContent = 'Check name';
  const name = document.createElement('input'); name.name = 'name'; name.value = checkTitle(initialName); name.required = true;
  name.dataset.templatePrefix = initialName.slice(0, initialName.length - name.value.length);
  name.maxLength = 200 - name.dataset.templatePrefix.length;
  nameLabel.append(name);
  const statusLabel = document.createElement('label'); statusLabel.textContent = 'Result';
  const status = document.createElement('select'); status.name = 'status'; status.required = true;
  for (const [value, label] of [['', 'Choose result'], ['pass', 'Passed'], ['fail', 'Failed'], ['pending', 'Pending'], ['unknown', 'Unknown']]) status.add(new Option(label, value));
  status.value = initialStatus; statusLabel.append(status);
  const referenceLabel = document.createElement('label'); referenceLabel.textContent = 'Evidence reference';
  const reference = document.createElement('input'); reference.name = 'reference'; reference.maxLength = 2000; reference.value = initialReference; referenceLabel.append(reference);
  const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Remove check'; remove.addEventListener('click', () => row.remove());
  row.append(nameLabel, statusLabel, referenceLabel,
    contextField('revision', 'Tested revision (optional)', initialRevision),
    contextField('environment', 'Tested environment (optional)', initialEnvironment), remove);
  mountEvidencePicker(row, reference);
  checks.append(row);
}
document.querySelector('#add-check').addEventListener('click', () => addCheck());
function setChecklistEnabled(enabled) {
  checklistReady = enabled;
  for (const item of checklistForm.querySelectorAll('button,input,select')) item.disabled = !enabled;
  document.querySelector('#load-check-template').disabled = !enabled;
}
async function loadChecklistState() {
  const message = document.querySelector('#checklist-load-message');
  const reload = document.querySelector('#reload-checklist');
  reload.disabled = true; setChecklistEnabled(false); message.textContent = 'Loading saved checklist…';
  try {
    const result = await invoke('getCurrentChecklist');
    if (result.status === 'found') {
      checks.replaceChildren();
      checklistForm.elements.targetRevision.value = result.target?.revision ?? '';
      checklistForm.elements.targetEnvironment.value = result.target?.environment ?? '';
      for (const item of result.checks) addCheck(item.name, item.status, item.reference, item.revision, item.environment);
      checklistBase = result.commentId;
      setDisplayText(message, `Loaded snapshot by ${result.author} (${result.created || 'time unknown'}). ${result.edited ? 'This Jira comment was edited. ' : ''}Data is team-reported, not independently verified.`);
      setChecklistEnabled(true);
    } else if (result.status === 'none') {
      checklistForm.elements.targetRevision.value = '';
      checklistForm.elements.targetEnvironment.value = '';
      checks.replaceChildren(); addCheck(); checklistBase = null;
      message.textContent = 'No saved structured checklist yet. Older checklist comments remain in Jira history.';
      setChecklistEnabled(true);
    } else {
      message.textContent = result.status === 'incomplete' ? 'More than 100 comments or unavailable history: cannot safely identify the current checklist.' : 'Checklist history is invalid or has concurrent edits. Review Jira comments before continuing.';
    }
  } catch (error) { message.textContent = `Could not load checklist: ${error.message || 'Check Jira access.'}`; }
  finally { reload.disabled = false; }
}
function currentChecklistDraft() {
  return {
    base: checklistBase,
    target: { revision: checklistForm.elements.targetRevision.value, environment: checklistForm.elements.targetEnvironment.value },
    rows: [...checks.children].map(row => Object.fromEntries(['name','status','reference','revision','environment']
      .map(name => {
        const field = row.querySelector('[name="' + name + '"]');
        return [name, name === 'name' ? (field.dataset.templatePrefix ?? '') + field.value : field.value];
      })))
  };
}
const checklistDraft = mountWorkspaceDraft(checklistForm, {
  getContext: view.getContext, name: 'review-checklist',
  canRestore: () => checklistReady && !document.querySelector('#save-checklist').disabled,
  read: currentChecklistDraft,
  restore: payload => {
    if (payload?.base !== checklistBase) return 'Jira changed after this draft. Compare it with the loaded checklist and copy the changes you want to keep.';
    if (!Array.isArray(payload.rows) || payload.rows.length > 20 || payload.rows.some(item => !item || typeof item !== 'object')) {
      throw new Error('Invalid checklist draft');
    }
    checklistForm.elements.targetRevision.value = String(payload.target?.revision ?? '').slice(0,120);
    checklistForm.elements.targetEnvironment.value = String(payload.target?.environment ?? '').slice(0,120);
    checks.replaceChildren();
    for (const item of payload.rows) addCheck(String(item.name || '').slice(0,200), String(item.status || '').slice(0,20),
      String(item.reference || '').slice(0,2000), String(item.revision || '').slice(0,120), String(item.environment || '').slice(0,120));
    if (!checks.children.length) addCheck();
  }
});
document.querySelector('#reload-checklist').addEventListener('click', loadChecklistState);
loadChecklistState();
async function submitReview(payload, button, output, onSuccess) {
  button.disabled = true; output.textContent = 'Saving Jira comment…';
  try {
    const result = await invoke('saveReview', payload);
    if (result.status === 'saved') {
      const labels = { ready: 'All checks passed with evidence.', blocked: 'Blocked: failed, pending, or stale evidence.', unknown: 'Unknown: some results, evidence, or test context are missing.' };
      const reasons = (result.evidenceIssues ?? []).map(({ name, code }) => `${checkTitle(name)}: ${code === 'evidence-stale' ? 'target mismatch' : 'test context missing'}`);
      output.textContent = [labels[result.outcome], ...reasons, 'Saved as a Jira comment.'].filter(Boolean).join(' ');
      button.disabled = false;
      appendCommentLink(output, result.commentId);
      onSuccess(result);
    }
    else if (result.status === 'rejected' || result.status === 'conflict') { output.textContent = result.message; button.disabled = false; }
    else output.textContent = result.message;
  } catch { output.textContent = 'Could not confirm the result. Check Jira comments before retrying.'; }
}
checklistForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = document.querySelector('#save-checklist'); const output = document.querySelector('#checklist-message');
  if (!checklistReady || button.disabled || !checklistForm.reportValidity()) return;
  if (!checks.children.length) { output.textContent = 'Add at least one check.'; return; }
  const { rows:values } = currentChecklistDraft();
  const target = { revision: checklistForm.elements.targetRevision.value, environment: checklistForm.elements.targetEnvironment.value };
  await submitReview({ kind: 'checklist', checks: values, target, baseCommentId: checklistBase }, button, output, (result) => { checklistBase = result.commentId; checklistDraft.clear(); });
});
decisionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = document.querySelector('#save-decision'); const output = document.querySelector('#decision-message');
  if (button.disabled || !decisionForm.reportValidity()) return;
  const values = Object.fromEntries(new FormData(decisionForm).entries());
  await submitReview({ kind: 'decision', ...values }, button, output, () => decisionForm.reset());
});


async function refreshContext() {
  const button = document.querySelector('#refresh-context');
  const message = document.querySelector('#context-message');
  const details = document.querySelector('#issue-context');
  const list = document.querySelector('#linked-work');
  button.disabled = true; message.textContent = 'Loading Jira issue…'; details.replaceChildren(); list.replaceChildren();
  try {
    const issue = await invoke('getIssueContext');
    const title = document.createElement('strong'); title.textContent = `${issue.key} — ${issue.summary}`;
    const summary = document.createElement('p'); summary.textContent = `Status: ${issue.status} · Owner: ${issue.assignee} · Due: ${issue.dueDate}`;
    details.append(title, summary);
    for (const item of [...issue.subtasks, ...issue.links]) {
      const row = document.createElement('li'); const link = document.createElement('button'); const info = document.createElement('p');
      link.type = 'button'; link.className = 'issue-link'; link.textContent = `${item.key} — ${item.summary}`;
      link.addEventListener('click', () => router.open(`/browse/${encodeURIComponent(item.key)}`).catch(() => { message.textContent = 'Could not open Jira issue.'; }));
      info.textContent = `${item.relationship} · ${item.status}`; row.append(link, info); list.append(row);
    }
    const missing = [];
    if (!issue.subtasksAvailable) missing.push('subtasks');
    if (!issue.linksAvailable) missing.push('issue links');
    message.textContent = missing.length ? `Jira did not return: ${missing.join(', ')}. Results may be incomplete.` : `${issue.subtasks.length} subtasks and ${issue.links.length} linked issues returned by Jira.`;
  } catch (error) { message.textContent = `Could not load linked work: ${error.message || 'Check Jira access.'}`; }
  finally { button.disabled = false; }
}
document.querySelector('#refresh-context').addEventListener('click', refreshContext);
refreshContext();
const subtaskForm = document.querySelector('#subtask-form');
const subtaskSelect = subtaskForm.elements.issueType;
const subtaskButton = document.querySelector('#create-subtask');
const subtaskMessage = document.querySelector('#subtask-message');
const subtaskOwnerQuery = document.querySelector('#subtask-owner-query');
const subtaskOwnerSearch = document.querySelector('#subtask-owner-search');
const subtaskOwner = subtaskForm.elements.assignee;
const subtaskDue = subtaskForm.elements.dueDate;
let subtaskGeneration = 0;
async function loadSubtaskFields() {
  const generation = ++subtaskGeneration;
  subtaskButton.disabled = true; subtaskDue.disabled = true; subtaskOwnerQuery.disabled = true; subtaskOwnerSearch.disabled = true; subtaskOwner.disabled = true;
  subtaskDue.value = ''; subtaskOwnerQuery.value = ''; subtaskOwner.replaceChildren(new Option('No owner selected', ''));
  subtaskMessage.textContent = 'Loading Jira subtask fields…';
  try {
    const result = await invoke('getSubtaskFields', { issueType: subtaskSelect.value });
    if (generation !== subtaskGeneration) return;
    subtaskDue.disabled = !result.dueDateAvailable;
    document.querySelector('#subtask-due-note').textContent = result.dueDateAvailable ? 'Saved as Jira due date.' : 'Due date unavailable on the Jira subtask create screen.';
    subtaskOwnerQuery.disabled = !result.assigneeAvailable; subtaskOwnerSearch.disabled = !result.assigneeAvailable;
    document.querySelector('#subtask-owner-note').textContent = result.assigneeAvailable ? 'Search and select an owner, or Jira may use its default.' : 'Assignee unavailable on the Jira subtask create screen.';
    subtaskButton.disabled = false; subtaskMessage.textContent = '';
  } catch (error) { if (generation === subtaskGeneration) subtaskMessage.textContent = `Could not load subtask fields: ${error.message || 'Check Jira access.'}`; }
}
subtaskSelect.addEventListener('change', loadSubtaskFields);
subtaskOwnerSearch.addEventListener('click', async () => {
  const query = subtaskOwnerQuery.value.trim(); const note = document.querySelector('#subtask-owner-note');
  subtaskOwner.replaceChildren(new Option('No owner selected', '')); subtaskOwner.disabled = true;
  if (query.length < 2) { note.textContent = 'Enter at least two characters.'; return; }
  const generation = subtaskGeneration; subtaskOwnerSearch.disabled = true; note.textContent = 'Searching Jira…';
  try {
    const users = await invoke('searchAssignees', { query });
    if (generation !== subtaskGeneration || query !== subtaskOwnerQuery.value.trim()) return;
    for (const user of users) subtaskOwner.add(new Option(user.displayName, user.accountId));
    subtaskOwner.disabled = !users.length;
    note.textContent = users.length ? 'Select an owner from the results. Results may be limited.' : 'No assignable owners found; try a different name.';
  } catch (error) { if (generation === subtaskGeneration) note.textContent = `Owner search failed: ${error.message || 'Check Jira access.'}`; }
  finally { if (generation === subtaskGeneration) subtaskOwnerSearch.disabled = false; }
});
subtaskOwnerQuery.addEventListener('input', () => { subtaskOwner.replaceChildren(new Option('No owner selected', '')); subtaskOwner.disabled = true; });
async function loadSubtaskTypes() {
  try {
    const types = await invoke('getSubtaskTypes'); subtaskSelect.replaceChildren();
    if (!types.length) { subtaskSelect.add(new Option('No subtask type available', '')); subtaskMessage.textContent = 'This project did not return an available subtask type.'; return; }
    for (const type of types) subtaskSelect.add(new Option(type.name, type.id));
    subtaskSelect.disabled = false; await loadSubtaskFields();
  } catch (error) { subtaskMessage.textContent = `Could not load subtask types: ${error.message || 'Check Jira access.'}`; }
}
subtaskForm.addEventListener('submit', async (event) => {
  event.preventDefault(); if (subtaskButton.disabled || !subtaskForm.reportValidity()) return;
  subtaskButton.disabled = true; subtaskMessage.textContent = 'Creating Jira subtask…';
  try {
    const payload = Object.fromEntries(new FormData(subtaskForm).entries());
    payload.assignee ??= ''; payload.dueDate ??= '';
    const result = await invoke('createSubtask', payload);
    if (result.status === 'created') { subtaskMessage.textContent = `Created subtask ${result.issueKey}. Check its assignment and details in Jira.`; subtaskForm.elements.summary.value = ''; subtaskButton.disabled = false; await refreshContext(); }
    else if (result.status === 'rejected') { subtaskMessage.textContent = result.message; subtaskButton.disabled = false; }
    else subtaskMessage.textContent = result.message;
  } catch { subtaskMessage.textContent = 'Could not confirm creation. Check Jira before trying again.'; }
});
loadSubtaskTypes();

const loadCheckTemplate = document.querySelector('#load-check-template');
loadCheckTemplate.addEventListener('click', async () => {
  const status = document.querySelector('#check-template-message'); loadCheckTemplate.disabled = true; status.textContent = 'Loading project template…';
  try {
    const template = await invoke('getChecklistTemplate');
    const existing = new Set([...checks.children].map((row) => row.querySelector('[name=name]').value.trim().toLocaleLowerCase()).filter(Boolean));
    let added = 0;
    for (const name of template.checks) { if (!existing.has(name.toLocaleLowerCase()) && checks.children.length < 20) { addCheck(name); existing.add(name.toLocaleLowerCase()); added++; } }
    status.textContent = template.configured ? `Added ${added} template check(s). Review the list; templates are not enforced.` : 'No project template found.';
  } catch (error) { status.textContent = `Could not load template: ${error.message || 'Check Jira access.'}`; }
  finally { loadCheckTemplate.disabled = false; }
});
async function refreshTimeline() {
  const button = document.querySelector('#refresh-timeline'); const message = document.querySelector('#timeline-message'); const list = document.querySelector('#timeline');
  button.disabled = true; message.textContent = 'Loading Jira history…'; list.replaceChildren();
  try {
    const page = await invoke('getIssueTimeline');
    for (const event of [...page.events].reverse()) {
      const row = document.createElement('li'); const header = document.createElement('strong');
      setDisplayText(header, `${event.author} · ${event.created || 'time unavailable'}`); row.append(header);
      for (const change of event.changes) { const detail = document.createElement('p'); detail.textContent = `${change.field}: ${change.before ?? 'not provided'} → ${change.after ?? 'not provided'}`; row.append(detail); }
      list.append(row);
    }
    message.textContent = `${page.events.length} entries loaded${page.startAt > 0 ? '; older entries not shown' : ''}. Results can change while loading.`;
  } catch (error) { message.textContent = `Could not load history: ${error.message || 'Check Jira access.'}`; }
  finally { button.disabled = false; }
}
document.querySelector('#refresh-timeline').addEventListener('click', refreshTimeline);
refreshTimeline();
async function refreshRemoteLinks() {
  const button = document.querySelector('#refresh-remote'); const message = document.querySelector('#remote-message'); const list = document.querySelector('#remote-links');
  button.disabled = true; message.textContent = 'Loading Jira links…'; list.replaceChildren();
  try {
    const links = await invoke('getRemoteLinks');
    for (const link of links) {
      const row = document.createElement('li');
      if (!link.url) { row.textContent = `${link.title} — link unavailable or unsupported`; }
      else { const open = document.createElement('button'); open.type = 'button'; open.className = 'issue-link'; open.textContent = link.title; open.addEventListener('click', () => openPublicUrl(router,link.url).catch(() => { message.textContent = 'Link was not opened.'; })); row.append(open); }
      list.append(row);
    }
    message.textContent = `${links.length} external link(s) returned by Jira.`;
  } catch (error) { message.textContent = `Could not load links: ${error.message || 'Check Jira access.'}`; }
  finally { button.disabled = false; }
}
document.querySelector('#refresh-remote').addEventListener('click', refreshRemoteLinks);
refreshRemoteLinks();

const notifyOwner = document.querySelector('#notify-owner');
notifyOwner.addEventListener('click', async () => {
  const output = document.querySelector('#notify-message'); notifyOwner.disabled = true; output.textContent = 'Requesting Jira notification…';
  try {
    const result = await invoke('notifyCurrentAssignee'); output.textContent = result.message;
    if (result.status === 'rejected') notifyOwner.disabled = false;
  } catch { output.textContent = 'Could not confirm the request. Check Jira before trying again.'; }
});

async function refreshAttachments() {
  const button = document.querySelector('#refresh-attachments'); const message = document.querySelector('#attachments-message'); const list = document.querySelector('#attachments');
  button.disabled = true; message.textContent = 'Loading Jira attachments…'; list.replaceChildren();
  try {
    const result = await invoke('getEvidenceAttachments');
    if (!result.available) { message.textContent = 'Jira did not provide attachment data; availability is unknown.'; return; }
    for (const item of result.items) { const row = document.createElement('li'); setDisplayText(row, `${item.name} · ${item.size === null ? 'size unavailable' : `${item.size} bytes`} · ${item.author} · ${item.created || 'time unavailable'}`); list.append(row); }
    message.textContent = `${result.items.length} attachment(s) returned by Jira.`;
  } catch (error) { message.textContent = `Could not load attachments: ${error.message || 'Check Jira access.'}`; }
  finally { button.disabled = false; }
}
document.querySelector('#refresh-attachments').addEventListener('click', refreshAttachments);
refreshAttachments();

mountConfluenceReader(document.querySelector('#confluence-reader'), invoke);
mountBitbucket(document.querySelector('#teamwork-graph'), invoke, router);
mountIssueWorkflow(document.querySelector('#issue-context'), invoke, router);
mountReleaseReadiness(document.querySelector('#issue-context'), invoke, router,
  () => main.dispatchEvent(new Event('changelens:open-checklist')));
mountDuplicateReview(document.querySelector('#issue-context'), invoke, router);
const discoverButton = document.querySelector('#discover-links');
discoverButton.addEventListener('click', async () => {
  const output = document.querySelector('#discover-message'); const list = document.querySelector('#discover-results');
  discoverButton.disabled = true; output.textContent = 'Checking Jira links…'; list.replaceChildren();
  try {
    const result = await invoke('discoverLinkedCandidates');
    for (const edge of result.edges) { const row = document.createElement('li'); row.textContent = `${edge.from} — ${edge.relationship || 'relationship unavailable'} → ${edge.to} (${edge.source})`; list.append(row); }
    const unavailable = result.nodes.filter((node) => node.status === 'unavailable');
    for (const node of unavailable) { const row = document.createElement('li'); row.textContent = `${node.key}: unavailable to this user`; list.append(row); }
    setDisplayText(output, `${result.edges.length} relationships; coverage partial (${result.scope.reasons.join(', ')}). Checked ${result.checkedAt}. Not a complete dependency graph.`);
  } catch (error) { output.textContent = `Could not discover Jira links: ${error.message || 'Check Jira access.'}`; }
  finally { discoverButton.disabled = false; }
});

mountGraphPullRequests({container: document.querySelector('#teamwork-graph'), invoke, router});

const actionsButton = document.querySelector('#load-actions');
actionsButton.addEventListener('click', async () => {
  const output = document.querySelector('#actions-message'); const list = document.querySelector('#action-items');
  actionsButton.disabled = true; output.textContent = 'Loading subtasks…'; list.replaceChildren();
  try {
    const result = await invoke('getActionTracking');
    if (result.status !== 'ok') { output.textContent = 'Jira did not provide subtask information; coverage is unknown.'; return; }
    for (const action of result.actions) {
      const li = document.createElement('li');
      if (!action.available) { li.textContent = `${action.key || 'Work item'}: unavailable`; }
      else {
        const open = document.createElement('button'); open.type = 'button'; open.className = 'issue-link'; open.textContent = `${action.key} — ${action.summary ?? 'Summary unavailable'}`;
        open.addEventListener('click', () => router.open(`/browse/${encodeURIComponent(action.key)}`).catch(() => { output.textContent = 'Could not open Jira work item.'; }));
        const info = document.createElement('p'); info.textContent = `Status: ${action.status ?? 'Unknown'} · Owner: ${action.assignee ?? 'Unassigned or unavailable'} · Due: ${action.dueDate ?? 'Not set or unavailable'}`;
        li.append(open, info);
      }
      list.append(li);
    }
    output.textContent = `${result.coverage.shown} of ${result.coverage.returned} returned subtasks shown; ${result.coverage.inaccessible} unavailable.${result.coverage.truncated ? ' List truncated.' : ''} ${result.note}`;
  } catch { output.textContent = 'Could not load subtask tracking; check Jira access.'; }
  finally { actionsButton.disabled = false; }
});

mountIntakeReceipt(document.querySelector('#intake-receipt'), invoke);

const main = document.querySelector('main');
const byId = id => document.getElementById(id);
const headingBefore = id => byId(id)?.previousElementSibling?.previousElementSibling;
wrapRange('issue-notification', byId('notify-owner'), byId('notify-message'));
wrapRange('subtask-tools', byId('linked-work')?.nextElementSibling, byId('subtask-message'));
wrapRange('linked-work-tools', headingBefore('refresh-context'), byId('linked-work'));
wrapRange('jira-link-discovery', headingBefore('discover-links'), byId('discover-results'));
wrapRange('issue-resources', headingBefore('refresh-remote'), byId('remote-links'));
wrapRange('jira-timeline', headingBefore('refresh-timeline'), byId('timeline'));
wrapRange('jira-attachments', headingBefore('refresh-attachments'), byId('attachments'));
wrapRange('test-evidence', headingBefore('report'), byId('message'));
const evidenceRequest = document.createElement('details');
const evidenceRequestTitle = document.createElement('summary');
evidenceRequestTitle.textContent = 'Request evidence for multiple checks';
const evidenceRequestForm = document.createElement('form');
const checksLabel = document.createElement('label');
checksLabel.textContent = 'Checks that need evidence (one per line)';
const requestedChecks = document.createElement('textarea');
requestedChecks.required = true;
requestedChecks.maxLength = 2500;
checksLabel.append(requestedChecks);
const contextLabel = document.createElement('label');
contextLabel.textContent = 'Context (optional)';
const requestContext = document.createElement('textarea');
requestContext.maxLength = 500;
contextLabel.append(requestContext);
const requestEvidence = document.createElement('button');
requestEvidence.type = 'submit';
requestEvidence.textContent = 'Post evidence request in Jira';
const requestStatus = document.createElement('p');
requestStatus.setAttribute('role', 'status');
evidenceRequestForm.append(checksLabel, contextLabel, requestEvidence, requestStatus);
evidenceRequest.append(evidenceRequestTitle, evidenceRequestForm);
byId('checklist-message').after(evidenceRequest);
wrapRange('review-checklist', headingBefore('load-check-template'), evidenceRequest);
evidenceRequestForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (requestEvidence.disabled || !evidenceRequestForm.reportValidity()) return;
  requestEvidence.disabled = true;
  requestStatus.textContent = 'Posting evidence request…';
  try {
    const result = await invoke('requestReviewEvidence', { checks: requestedChecks.value, context: requestContext.value });
    if (result.status === 'saved') {
      requestStatus.textContent = 'Evidence request posted as a Jira comment.';
      evidenceRequestForm.reset();
      appendCommentLink(requestStatus, result.commentId);
    } else {
      requestStatus.textContent = result.message;
    }
  } catch (error) {
    requestStatus.textContent = error.message || 'Could not confirm the request. Check Jira before trying again.';
  } finally {
    requestEvidence.disabled = false;
  }
});
const operationalReview = operationalReviewPanel(invoke, appendCommentLink);
byId('decision-message').after(operationalReview);
wrapRange('human-release-decision', headingBefore('decision'), operationalReview);
wrapRange('recent-test-reports', headingBefore('refresh'), byId('reports'));
mountConnectionGuide(main);
void mountThemedWorkspace(themeReady, {
  main,
  surface: 'issue',
  getContext: view.getContext,
  getShareLink: async () => {
    const issueKey = (await view.getContext()).extension?.issue?.key;
    return issueKey ? router.getUrl({ target: NavigationTarget.Issue, issueKey }) : null;
  },
  invoke,
  openIssue: issueKey => router.open({ target: NavigationTarget.Issue, issueKey }),
  openSource: url => openPublicUrl(router,url),
  otherSurface: async featureName => {
    const context = await view.getContext();
    const projectKey = context.extension?.project?.key;
    if (!projectKey) throw new Error('Project context is unavailable.');
    await router.open({ target: NavigationTarget.Module, moduleKey: 'changelens-project-page', projectKey,
      ...(featureName ? { path: '/?feature=' + encodeURIComponent(featureName) } : {}) });
  }
});
