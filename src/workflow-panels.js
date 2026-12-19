import { setDisplayText } from './navigation/display-values.js';
import {reportButtons} from './navigation/report-download.js';
import {reportPresentation} from './navigation/report-presentation.js';
import { inlineConfirmation } from './navigation/confirmation.js';

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) setDisplayText(node,text);
  return node;
}
function field(parent, label, type = 'input') {
  const wrapper = element('label', label);
  const control = element(type);
  wrapper.append(control);
  parent.append(wrapper);
  return control;
}
function button(parent, title, action) {
  const control = element('button', title);
  control.type = 'button';
  control.addEventListener('click', action);
  parent.append(control);
  return control;
}
function panel(anchor, title, description) {
  const section = element('section');
  section.className = 'work-overview';
  const status = element('p');
  status.setAttribute('role', 'status');
  const results = element('div');
  section.append(element('h2', title), element('p', description), status, results);
  anchor.after(section);
  return { section, status, results };
}
async function run(event, status, action) {
  const control = event.currentTarget;
  control.disabled = true;
  status.textContent = 'Working…';
  try { await action(); }
  catch (error) { status.textContent = error.message || 'Could not complete the request.'; }
  finally { control.disabled = false; }
}
function issueButton(parent, key, router) {
  button(parent, key, () => router.open(`/browse/${encodeURIComponent(key)}`).catch(() => {})).className = 'issue-link';
}

export function mountIssueWorkflow(anchor, invoke, router) {
  const consumers = panel(anchor, 'Consumer readiness', 'Direct Jira links are impact candidates. Select an issue to review whether it is an affected consumer.');
  consumers.section.id = 'consumer-readiness';
  const refreshConsumers = button(consumers.section, 'Load linked candidates', event => run(event, consumers.status, async () => {
    consumers.results.replaceChildren();
    const { rows, observed, canReview } = await invoke('getConsumerReadiness');
    for (const row of rows) {
      const group = element('p');
      issueButton(group, row.key, router);
      group.append(document.createTextNode(row.availability !== 'available' ? ' · Unavailable' :
        ` · ${row.summary ?? 'Summary unavailable'} · ${row.labels.join(', ') || 'Relationship unknown'} · Impact: ${row.impact} · Owner: ${row.owner ?? 'unknown'} · Readiness: ${row.readiness} · Target: ${row.target?.revision || 'unknown'} / ${row.target?.environment || 'unknown'}`));
      if (canReview && row.availability === 'available') {
        const select = field(group, 'Review dependency impact', 'select');
        for (const [label, value] of [['Unreviewed', 'unreviewed'], ['Confirmed consumer', 'confirmed'], ['Not affected', 'not-affected']]) {
          select.add(new Option(label, value));
        }
        select.value = row.impact;
        const pacticipant = field(group, 'Pact participant name for this consumer (optional)');
        pacticipant.maxLength = 100;
        pacticipant.value = row.pacticipant ?? '';
        button(group, 'Save impact decision', event => run(event, consumers.status, async () => {
          await invoke('setConsumerMapping', { key: row.key, state: select.value, pacticipant: pacticipant.value });
          consumers.status.textContent = 'Impact decision saved.';
          refreshConsumers.click();
        }));
      }
      consumers.results.append(group);
    }
    consumers.status.textContent = `Showing ${rows.length} of ${observed} direct links returned by Jira. ${rows.filter(row => row.impact === 'confirmed').length} shown as confirmed by a project approver.`;
  }));

  const notes = panel(consumers.section, 'Private notes', 'New notes are encrypted in your browser. Share the note code and the separate key privately. The recipient can open the note once.');
  notes.section.id = 'private-notes';
  const recipient = field(notes.section, 'Recipient Jira account ID');
  recipient.maxLength = 128;
  const text = field(notes.section, 'Note text', 'textarea');
  text.maxLength = 4000;
  const expiry = field(notes.section, 'Expires after', 'select');
  for (const [title, value] of [['1 hour', '1'], ['24 hours', '24'], ['7 days', '168']]) expiry.add(new Option(title, value));
  const code = field(notes.section, 'Note code');
  code.maxLength = 36;
  code.autocomplete = 'off';
  const decryptionKey = field(notes.section, 'Private note key');
  decryptionKey.type = 'password';
  decryptionKey.maxLength = 64;
  decryptionKey.autocomplete = 'off';
  const share = element('textarea');
  share.hidden = true;
  share.readOnly = true;
  notes.section.append(share);
  const content = element('pre');
  content.className = 'confluence-storage-text';
  notes.section.append(content);
  code.addEventListener('input', () => { content.textContent = ''; });
  button(notes.section, 'Create private note', event => run(event, notes.status, async () => {
    content.textContent = '';
    if (!text.value.trim()) throw new Error('Enter the note text.');
    const { shareKey, envelope } = await encryptNote(text.value);
    const note = await invoke('createPrivateNote', { recipient: recipient.value.trim(), envelope, hours: Number(expiry.value) });
    code.value = note.code;
    text.value = '';
    share.value = shareKey;
    share.hidden = false;
    notes.status.textContent = `Share the note code and private key separately. Expires ${new Date(note.expires).toLocaleString()}.`;
  }));
  button(notes.section, 'Open note', event => run(event, notes.status, async () => {
    content.textContent = '';
    const requested = code.value.trim();
    const key = decryptionKey.value.trim();
    const verifier = key ? await noteVerifier(key) : undefined;
    const note = await invoke('openPrivateNote', { code: requested, verifier });
    decryptionKey.value = '';
    const value = note.envelope ? await decryptNote(note.envelope, key) : note.text;
    if (code.value.trim() === requested) content.textContent = value;
    notes.status.textContent = 'Note opened.';
  }));
  button(notes.section, 'Clear from view', () => { content.textContent = ''; share.value = ''; share.hidden = true; decryptionKey.value = ''; notes.status.textContent = 'Note and key cleared from view.'; });
  const revoke = button(notes.section, 'Revoke note', event =>
    run(event, notes.status, async () => {
      const requested = code.value.trim();
      if (!requested) { notes.status.textContent = 'Enter the note code to revoke.'; return; }
      if (!confirmRevoke.confirm(requested, () => {
        notes.status.textContent = `Revoke note ${requested}? Select Confirm to remove access.`;
      })) return;
      await invoke('revokePrivateNote', { code: requested });
      content.textContent = '';
      notes.status.textContent = 'Note revoked.';
    })
  );
  const confirmRevoke = inlineConfirmation(revoke);
  code.addEventListener('input', () => confirmRevoke.reset());
  button(notes.section, 'Show access history', event => run(event, notes.status, async () => {
    notes.results.replaceChildren();
    const result = await invoke('getPrivateNoteHistory', { code: code.value.trim() });
    for (const item of result.history) notes.results.append(element('p', `${item.action} · ${new Date(item.at).toLocaleString()}`));
    notes.status.textContent = result.more ? 'Showing a portion of the access history.' : 'Access history loaded.';
  }));

  const overdue = panel(notes.section, 'Overdue escalation', 'The assignee or a project approver can notify a configured approver about overdue work.');
  overdue.section.id = 'overdue-escalation';
  const approver = field(overdue.section, 'Approver Jira account ID');
  approver.maxLength = 128;
  const confirmation = field(overdue.section, 'I want Jira to email this approver');
  confirmation.type = 'checkbox';
  button(overdue.section, 'Request escalation email', event =>
    run(event, overdue.status, async () => {
      if (!confirmation.checked) throw new Error('Confirm the email request before submitting.');
      const result = await invoke('escalateOverdueIssue', { recipient: approver.value.trim(), confirmed: true });
      confirmation.checked = false;
      overdue.status.textContent = result.status === 'queued' ? 'Jira accepted the email request. Delivery is pending verification.' :
        result.status === 'rejected' ? `Jira rejected the request (HTTP ${result.httpStatus}).` : 'Jira did not confirm the result. Check before retrying.';
    })
  );
}

export function mountProjectWorkflow(anchor, invoke, router) {
  const report = panel(anchor, 'Project report', 'Summarize up to 100 visible Jira work items. Save a personal baseline to compare later visits.');
  report.section.id = 'project-report';
  let current;
  const resetPdf = reportButtons(report.section, 'ChangeLens project report', () => current, reportPresentation('workspace'));
  const exportText = field(report.section, 'Report JSON', 'textarea');
  exportText.readOnly = true;
  exportText.hidden = true;
  button(report.section, 'Load project report', event => run(event, report.status, async () => {
    current = undefined;
    resetPdf();
    report.results.replaceChildren();
    exportText.hidden = true;
    exportText.value = '';
    current = await invoke('getProjectReport', { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
    const baseline = current.baseline?.timeZone === current.timeZone ? current.baseline : null;
    for (const [key, label] of [['observed', 'Observed'], ['completed', 'Completed'], ['overdue', 'Overdue'], ['unassigned', 'Unassigned open'], ['unknownStatus', 'Unknown status']]) {
      const delta = baseline ? current.counts[key] - baseline.counts[key] : null;
      report.results.append(element('p', `${label}: ${current.counts[key]}${delta === null ? '' : ` (${delta > 0 ? '+' : ''}${delta} since baseline)`}`));
    }
    for (const row of current.rows.filter(row => row.overdue)) {
      const item = element('p');
      issueButton(item, row.key, router);
      item.append(document.createTextNode(` · ${row.summary} · Due ${row.dueDate}`));
      report.results.append(item);
    }
    report.results.append(element('p', `Blocked checklists: ${current.blocked.length} across ${current.checklistCoverage} inspected open items.`));
    for (const key of current.blocked) {
      const item = element('p');
      issueButton(item, key, router);
      report.results.append(item);
    }
    setDisplayText(report.status, `${current.complete ? 'Visible search results loaded.' : 'Partial report. More Jira issues may exist.'}${baseline ? ` Baseline: ${baseline.at}.` : ''}`);
  }));
  button(report.section, 'Capture and save a baseline', event => run(event, report.status, async () => {
    const reportData = await invoke('getProjectReport', {
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', saveBaseline: true
    });
    setDisplayText(report.status, `Baseline saved for your account at ${reportData.baseline.at}. Load the report to compare observed counts.`);
  }));
  button(report.section, 'Show export', () => {
    if (!current) { report.status.textContent = 'Load the report first.'; return; }
    exportText.hidden = false;
    exportText.value = JSON.stringify(current, null, 2);
    exportText.select();
  });

  const reminders = panel(report.section, 'Reminder recovery', 'Check your recent Jira reminder attempts. A rate-limited attempt can be retried once while it still matches today’s assignment and due date.');
  reminders.section.id = 'reminder-recovery';
  button(reminders.section, 'Check my attempts', event => run(event, reminders.status, async () => {
    reminders.results.replaceChildren();
    const data = await invoke('getReminderHistory');
    for (const row of data.rows) {
      const item = element('p');
      issueButton(item, row.issueKey, router);
      item.append(document.createTextNode(` · ${row.status} · ${new Date(row.createdAt).toLocaleString()} `));
      if (row.canRetry) button(item, 'Retry once', event => run(event, reminders.status, async () => {
        const result = await invoke('retryRateLimitedReminder', { id: row.id });
        reminders.status.textContent = result.status === 'queued' ? 'Jira accepted the retry.' : 'Jira did not confirm the retry. Check before requesting another email.';
        item.lastElementChild.remove();
      }));
      reminders.results.append(item);
    }
    reminders.status.textContent = `${data.rows.length} visible attempt(s).${data.partial ? ' Results are limited.' : ''}`;
  }));

  const email = panel(reminders.section, 'Email intake recovery', 'Project admins can check for incomplete issue creation or attachment uploads.');
  email.section.id = 'email-recovery';
  button(email.section, 'Check email receipts', event => run(event, email.status, async () => {
    email.results.replaceChildren();
    const result = await invoke('getEmailRecovery');
    if (!result.configured) { email.status.textContent = 'Email intake is not configured for this project.'; return; }
    for (const row of result.rows) {
      const item = element('p', `${row.status} · ${row.label} `);
      if (row.issueKey) issueButton(item, row.issueKey, router);
      email.results.append(item);
    }
    email.status.textContent = `${result.rows.length} receipt(s) to review.${result.partial ? ' Results are limited.' : ''}`;
  }));
}
import { encryptNote, decryptNote, noteVerifier } from './actions/note-crypto.js';

