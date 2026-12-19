import { incidentProofStatus, proofStatus } from '../release/proof-status.js';
import { checkTitle, readableTimes } from './display-values.js';
import { pdfReport, reportButtons } from './report-download.js';
import { projectBrief } from './work-brief.js';
import { reportPresentation } from './report-presentation.js';

export function summaryAction(proof) {
  if (!proof?.criteria?.length) return {
    label: 'Open saved checklist', feature: 'Saved Review Checklists',
    detail: proof?.status === 'none' ? 'Save an acceptance checklist.' : 'Review checklist availability.'
  };
  const priorities = ['Regression reproduced', 'Inconclusive', 'No test linked', 'Result not received'];
  const next = priorities.map(verdict => proof.criteria.find(check => check.verdict === verdict)).find(Boolean)
    ?? proof.criteria.find(check => check.verdict !== 'Verified');
  if (!next) return { label: 'Open release readiness', feature: 'Release Readiness Dashboard',
    detail: 'All listed criteria are verified. Review the release snapshot.' };
  const detail = next.name + ' — ' + next.reason;
  if (next.verdict === 'No test linked') return { label: 'Link a reviewed test', feature: 'Saved Review Checklists', detail };
  if (!proof.commit) return { label: 'Set release target', feature: 'Release Readiness Dashboard', detail };
  return { label: 'Review signed run', feature: 'Replay a resolved incident', detail };
}

function reportText(issue, proof, timeline, history) {
  const lines = [
    'Change Status Summary', issue.key + ' · ' + issue.summary, '',
    'Current situation', 'Jira status: ' + issue.status,
    'Owner: ' + issue.assignee, 'Due date: ' + issue.dueDate,
    proof?.commit ? 'Release target: ' + proof.commit : '',
    '', 'Current evidence',
    ...(proof?.criteria ?? []).map(check => [checkTitle(check.name), check.verdict, check.source].filter(Boolean).join(' · ')),
    '', 'What’s needed'
  ];
  if (proof?.status === 'found') {
    const pending = proof.criteria.filter(check => check.verdict !== 'Verified');
    for (const check of pending) lines.push(checkTitle(check.name) + ' · ' + check.verdict, check.reason);
    if (!pending.length) lines.push('No pending criteria in the current saved checklist.');
  } else {
    lines.push(proof?.status === 'none' ? 'Save an acceptance checklist.' : 'Review checklist availability before assessing this change.');
  }
  lines.push('', 'Changes done');
  for (const check of proof?.criteria ?? []) {
    if (check.verdict === 'Verified') lines.push(checkTitle(check.name) + ' · Verified');
  }
  for (const run of history?.rows ?? []) {
    const commit = run.steps?.find(step => step.stage === 'candidate')?.commits?.join(' / ');
    lines.push([run.result, readableTimes(run.at ?? '',true), commit, run.source].filter(Boolean).join(' · '));
  }
  if (!history) lines.push('Signed run history unavailable.');
  else if (history.partial) lines.push('Showing recent signed runs. Older runs may exist.');
  else if (!history.rows.length) lines.push('No signed runs recorded.');
  if (!timeline) lines.push('Jira change history unavailable.');
  else {
    for (const event of [...timeline.events].reverse()) {
      for (const change of event.changes) {
        lines.push([event.created, change.field + ': ' + (change.before ?? 'Unavailable') + ' → ' + (change.after ?? 'Unavailable')].filter(Boolean).join(' · '));
      }
    }
    if (timeline.startAt !== 0 || !Number.isInteger(timeline.total) || timeline.events.length < timeline.total) {
      lines.push('Showing recent Jira changes. History coverage is limited.');
    }
  }
  return lines;
}

function assistantReview(issue, proof) {
  const criteria = proof?.criteria ?? [];
  const verified = criteria.filter(check => check.verdict === 'Verified').length;
  const pending = criteria.length - verified;
  const verdict = !criteria.length ? 'Evidence unavailable' : pending ? 'Needs review' : 'All listed criteria verified';
  const rows = [
    'Assistant Review', issue.key, '',
    'Verdict: ' + verdict,
    'Verified criteria: ' + verified + ' of ' + criteria.length,
    'Selected release target: ' + (proof?.commit ?? 'Unavailable'),
    '', 'Evidence checked'
  ];
  if (!criteria.length) rows.push('A readable checklist with acceptance criteria is required.');
  const findings = [
    ...criteria.filter(check => check.verdict !== 'Verified'),
    ...criteria.filter(check => check.verdict === 'Verified')
  ];
  for (const check of findings.slice(0, 4)) {
    rows.push(checkTitle(check.name).slice(0, 110) + ' · ' + check.verdict);
    if (check.reason) rows.push(check.reason.slice(0, 160));
    if (check.source) rows.push(check.source);
  }
  if (findings.length > 4) rows.push('Showing 4 of ' + findings.length + ' findings. See the issue checklist for all criteria.');
  const next = findings.find(check => check.verdict !== 'Verified');
  rows.push('', 'Next action', next?.reason ?? (criteria.length
    ? 'Review linked evidence in the existing release approval workflow.'
    : 'Open Saved Review Checklists and add or restore the acceptance criteria.'));
  rows.push(
    '',
    'This analysis may contain errors or omissions and reflects the evidence available at the time of export. Verify the linked sources before relying on its findings.',
    'The authorized human reviewer is responsible for the final decision and any resulting action. ChangeLens and its Assistant are not responsible for decisions made in reliance on this analysis, to the extent permitted by applicable law.'
  );
  return rows;
}

export function mountChangeStatusSummary(anchor, invoke, openReports, openFeature) {
  const section = document.createElement('section');
  section.className = 'cl-change-summary';
  section.setAttribute('aria-label', 'Change Status Summary');
  const controls = document.createElement('div');
  controls.className = 'cl-change-summary-controls';
  const title = document.createElement('strong');
  title.textContent = 'Change Status Summary';
  controls.append(title);

  function button(label, handler) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'workspace-secondary';
    control.textContent = label;
    control.addEventListener('click', handler);
    controls.append(control);
    return control;
  }
  const preview = document.createElement('div');
  preview.className = 'cl-change-summary-preview';
  preview.setAttribute('role', 'region');
  preview.setAttribute('aria-label', 'Change Status Summary PDF preview');
  preview.tabIndex = 0;
  preview.hidden = true;
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const timestamp = document.createElement('small');
  const actionRow = document.createElement('div');
  actionRow.className = 'cl-change-summary-controls';
  actionRow.hidden = true;
  const actionDetail = document.createElement('span');
  const nextAction = document.createElement('button');
  nextAction.type = 'button';
  nextAction.className = 'workspace-secondary';
  nextAction.addEventListener('click', () => openFeature(nextAction.dataset.feature));
  actionRow.append(actionDetail, nextAction);
  let snapshot;
  let loading;
  let timer;

  function schedule() {
    clearTimeout(timer);
    if (section.isConnected && !preview.hidden) {
      timer = setTimeout(() => {
        if (document.hidden) schedule();
        else void refresh(false);
      }, 60000);
    }
  }

  async function load(forceRender) {
    const calls = await Promise.allSettled([
      invoke('getIssueContext'),
      invoke('getChangeSummaryCriteria'),
      invoke('getIssueTimeline'),
      invoke('rehearsal', { feature: 'Replay a resolved incident', action: 'read' })
    ]);
    const [issue, storedProof, timeline, history] = calls.map(call => call.status === 'fulfilled' ? call.value : null);
    const proof = storedProof && { ...storedProof, criteria:storedProof.criteria?.map(row =>
      row.verdict === proofStatus.verified && incidentProofStatus([row], storedProof.maxAgeHours) !== proofStatus.verified
        ? { ...row, verdict:proofStatus.unavailable, reason:'Stored proof is outside the current evidence window or its timestamp is unavailable.' }
        : row) };
    if (!issue?.key || (proof?.issueKey && proof.issueKey !== issue.key)) throw new Error('Issue unavailable.');
    const checkedAt = new Date();
    const lines = reportText(issue, proof, timeline, history);
    const review = assistantReview(issue, proof);
    const text = JSON.stringify([lines, review]);
    if (forceRender || text !== snapshot?.text || issue.key !== snapshot?.key) {
      lines.splice(2, 0, 'Evidence checked at ' + readableTimes(checkedAt.toISOString(),true));
      const pages = [];
      const pdf = await pdfReport(lines, (canvas, pageText) => {
        const page = document.createElement('canvas');
        page.width = canvas.width;
        page.height = canvas.height;
        page.getContext('2d').drawImage(canvas, 0, 0);
        page.setAttribute('role', 'img');
        page.setAttribute('aria-label', pageText.join('\n'));
        pages.push(page);
      }, reportPresentation('workspace', {review}));
      const position = preview.scrollTop;
      preview.replaceChildren(...pages);
      preview.scrollTop = position;
      snapshot = { key: issue.key, text, pdf };
    }
    const action = summaryAction(proof);
    actionDetail.textContent = 'Owner: ' + issue.assignee + ' · ' + action.detail;
    nextAction.textContent = action.label;
    nextAction.dataset.feature = action.feature;
    actionRow.hidden = false;
    timestamp.textContent = 'Last refreshed ' + checkedAt.toLocaleTimeString();
    status.textContent = calls.some(call => call.status === 'rejected') ? 'Some sources were unavailable.' : '';
  }

  function refresh(showProgress = true) {
    if (loading) return loading;
    if (showProgress) status.textContent = 'Refreshing summary…';
    refreshButton.disabled = true;
    loading = load(showProgress).catch(() => {
      snapshot = undefined;
      preview.replaceChildren();
      timestamp.textContent = '';
      actionRow.hidden = true;
      status.textContent = 'Could not load the summary. Try refreshing.';
    }).finally(() => {
      loading = undefined;
      refreshButton.disabled = false;
      schedule();
    });
    return loading;
  }

  const view = button('View PDF', () => {
    preview.hidden = !preview.hidden;
    view.textContent = preview.hidden ? 'View PDF' : 'Hide PDF';
    view.setAttribute('aria-expanded', String(!preview.hidden));
    if (preview.hidden) clearTimeout(timer);
    else void refresh();
  });
  view.setAttribute('aria-expanded', 'false');
  const refreshButton = button('Refresh summary', () => void refresh());
  const download = button('Download PDF', async () => {
    download.disabled = true;
    try {
      await refresh();
      if (!snapshot) return;
      const url = URL.createObjectURL(snapshot.pdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = snapshot.key + '-change-status-summary.pdf';
      section.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } finally {
      download.disabled = false;
    }
  });
  button('Open Reports', async () => {
    try { await openReports(); }
    catch { status.textContent = 'Could not open Reports. Try again.'; }
  });
  section.append(controls, actionRow, timestamp, status, preview);
  anchor.after(section);
}

export function mountProjectStatusSummary(anchor, invoke) {
  const section = document.createElement('section');
  section.className = 'cl-change-summary';
  const title = document.createElement('h4');
  title.textContent = 'Project Status Summary';
  const status = document.createElement('p');
  status.setAttribute('role','status');
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.textContent = 'Refresh summary';
  section.append(title,refresh,status);
  let snapshot;
  const reset = reportButtons(section,'ChangeLens project status summary',()=>snapshot,reportPresentation('workspace',{pdfOnly:true}));
  refresh.onclick = async () => {
    if(refresh.disabled)return;
    refresh.disabled=true;
    snapshot=undefined;
    reset();
    status.textContent='Reading visible project evidence…';
    try {
      const report=await invoke('getProjectReport',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'});
      const brief=projectBrief(report);
      snapshot={
        Project:report.project,
        'Last checked':new Date().toISOString(),
        'Current situation':brief.progress,
        'Current evidence':brief.coverage,
        'What’s needed':brief.next,
        'Changes done':report.rows.filter(row=>row.done===true).map(({key,summary})=>({issue:key,summary}))
      };
      status.textContent=brief.coverage;
    } catch {status.textContent='Project evidence unavailable. Check Jira access and refresh.';}
    finally {refresh.disabled=false;}
  };
  anchor.after(section);
}
