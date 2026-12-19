import { setDisplayText, checkTitle } from './display-values.js';
function node(tag, text, className) {
  const item = document.createElement(tag);
  if (text) setDisplayText(item,text);
  if (className) item.className = className;
  return item;
}

function button(title, handler) {
  const control = node('button', title, 'workspace-secondary');
  control.type = 'button';
  control.addEventListener('click', handler);
  return control;
}

function select(label, options, change) {
  const field = node('label', label);
  const control = node('select');
  for (const [value, text] of options) control.add(new Option(text, value));
  control.addEventListener('change', () => change(control.value));
  field.append(control);
  return field;
}

function table(columnNames) {
  const wrapper = node('div', null, 'workspace-table-scroll');
  const grid = node('table');
  const head = grid.createTHead().insertRow();
  for (const label of columnNames) {
    const cell = node('th', label);
    cell.scope = 'col';
    head.append(cell);
  }
  wrapper.append(grid);
  return { wrapper, body: grid.createTBody() };
}

function row(body, values) {
  const current = body.insertRow();
  for (const value of values) {
    const cell = current.insertCell();
    if (typeof value === 'string') cell.textContent = value;
    else if (value) cell.append(value);
  }
  return current;
}
function statusBadge(value) {
  const status = String(value || 'unknown').trim().toLowerCase();
  const label = status.replaceAll(/[-_]/g, ' ');
  const badge = node('span', label.charAt(0).toUpperCase() + label.slice(1), 'workspace-status-badge');
  if (['ready','pass','passed','verified','complete'].includes(status)) badge.dataset.tone = 'success';
  else if (['pending','unreviewed','needs-review'].includes(status)) badge.dataset.tone = 'warning';
  else if (['blocked','fail','failed','error'].includes(status)) badge.dataset.tone = 'danger';
  return badge;
}

function timeLabel(value) {
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && value ? time.toLocaleString() : 'Time unavailable';
}

function livePanel(title, loadLabel, load) {
  const panel = node('details', null, 'workspace-live-overview');
  const status = node('p', null, 'workspace-load-status');
  status.setAttribute('role', 'status');
  const output = node('div');
  const refresh = button(loadLabel, async () => {
    refresh.disabled = true;
    output.setAttribute('aria-busy', 'true');
    status.removeAttribute('data-tone');
    status.textContent = 'Loading Jira data…';
    try {
      const message = await load(output);
      status.textContent = message + ' · Last checked ' + timeLabel(new Date());
    } catch {
      status.dataset.tone = 'danger';
      status.textContent = 'Could not refresh. Check Jira access and try again.';
    } finally {
      output.removeAttribute('aria-busy');
      refresh.disabled = false;
    }
  });
  panel.append(node('summary', title), refresh, status, output);
  return panel;
}

function projectTriage(invoke, openIssue, getContext) {
  let report;
  let filter = '';
  let selectedIssue = '';
  let triageOutput;
  let savedKey;
  const selected = new Set();
  const filters = [
    ['', 'All visible changes', () => true],
    ['mine', 'My open changes', item => item.done === false && item.isMine === true],
    ['others', 'Open with another owner', item => item.done === false && item.isMine === false],
    ['overdue', 'Overdue', item => item.overdue],
    ['unassigned', 'Open and unassigned', item => item.done === false && !item.assignee],
    ['blocked', 'Blocked checklist', item => item.readiness === 'blocked'],
    ['needs-evidence', 'Evidence review needed', item => item.done === false && ['unknown', 'blocked'].includes(item.readiness)]
  ];
  const tray = node('section', null, 'workspace-batch-tray');
  const details = node('section', null, 'workspace-change-detail');
  const counts = node('div', null, 'workspace-change-counts');
  const savedMessage = node('p');
  savedMessage.setAttribute('role', 'status');
  function showSelected(item) {
    selectedIssue = item?.key ?? '';
    details.hidden = !item;
    details.replaceChildren();
    if (!item) return;
    for (const control of triageOutput.querySelectorAll('[data-change-key]')) {
      control.setAttribute('aria-pressed', String(control.dataset.changeKey === selectedIssue));
    }
    const next = item.done === true ? 'Review the recorded issue history' :
      !item.assignee ? 'Assign an owner in Jira' :
      item.readiness === 'blocked' ? 'Review the blocked checklist' :
      item.overdue ? 'Review the overdue due date' :
      item.readiness === 'unknown' ? 'Review available evidence' : 'Open the issue to review the next step';
    details.append(node('h3', item.key + ' · ' + (item.summary || 'Untitled')),
      node('p', `Service · ${item.service ?? 'Unavailable'}`), node('p', `Jira status · ${item.status}`),
      node('p', `Owner · ${item.assignee ?? 'Unassigned'} · Due ${item.dueDate ?? 'Unavailable'}`),
      statusBadge(item.readiness ?? 'Unchecked'), node('p', next),
      button('Open Jira issue', () => openIssue(item.key).catch(() => { savedMessage.textContent = 'Could not open this Jira issue.'; })));
  }
  function paintTray() {
    tray.replaceChildren();
    tray.hidden = !selected.size;
    if (!selected.size) return;
    const visible = report.rows.filter(row => selected.has(row.key));
    tray.append(node('h3', `Batch review · ${visible.length} selected`),
      button('Clear selection', () => { selected.clear(); paint(); }));
    const items = node('ul');
    for (const item of visible) {
      const row = node('li');
      row.append(button(item.key, () => showSelected(item)));
      row.append(document.createTextNode(` · ${item.readiness ?? 'Checklist unchecked'} · ${item.assignee ?? 'Unassigned'}`));
      items.append(row);
    }
    tray.append(items);
  }
  const filterField = select('Filter changes', filters.map(([id, label]) => [id, label]), value => {
    filter = value;
    paint();
  });
  function setFilter(value) {
    filter = value;
    filterField.querySelector('select').value = value;
    paint();
  }
  function paint() {
    if (!report) return;
    const rows = report.rows.filter(filters.find(([id]) => id === filter)[2]);
    const grid = table(['Select', 'Jira change', 'Owner', 'Due', 'Checklist']);
    for (const item of rows) {
      const link = button(item.key + ' · ' + (item.summary || 'Untitled'), () => showSelected(item));
      link.dataset.changeKey = item.key;
      link.setAttribute('aria-pressed', String(selectedIssue === item.key));
      const check = node('input');
      check.type = 'checkbox';
      check.checked = selected.has(item.key);
      check.setAttribute('aria-label', 'Select ' + item.key + ' for review');
      check.addEventListener('change', () => {
        if (check.checked) selected.add(item.key);
        else selected.delete(item.key);
        paintTray();
      });
      const line = row(grid.body, [check, link, item.assignee ?? 'Unassigned', item.dueDate ?? '—', statusBadge(item.readiness ?? 'Unchecked')]);
      line.classList.add('workspace-clickable-change');
      line.addEventListener('click', event => {
        if (!event.target.closest('button, input')) showSelected(item);
      });
    }
    counts.replaceChildren();
    for (const [id, label, matches] of filters.filter(([key]) => ['mine','overdue','blocked','needs-evidence'].includes(key))) {
      const control = button(`${label} · ${report.rows.filter(matches).length}`, () => setFilter(filter === id ? '' : id));
      control.setAttribute('aria-pressed', String(filter === id));
      counts.append(control);
    }
    const status = node('p', `${rows.length} visible changes · ${report.checklistCoverage} checklists inspected`);
    status.setAttribute('role', 'status');
    triageOutput.replaceChildren(counts, status, rows.length ? grid.wrapper : node('p','No visible changes match this view.'), details, tray);
    showSelected(rows.find(item => item.key === selectedIssue) ?? rows[0]);
    paintTray();
  }
  const panel = livePanel('Changes workspace', 'Load Jira changes', async () => {
    report = await invoke('getProjectReport', { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
    const visible = new Set(report.rows.map(item => item.key));
    for (const key of selected) if (!visible.has(key)) selected.delete(key);
    paint();
    return report.complete ? 'Project search complete' : 'Partial Jira search results';
  });
  triageOutput = panel.lastElementChild;
  const saveView = button('Save this view', () => {
    if (!savedKey) return;
    try {
      localStorage.setItem(savedKey, filter);
      savedMessage.textContent = 'Saved this view in your browser.';
    } catch { savedMessage.textContent = 'Your browser could not save this view.'; }
  });
  saveView.disabled = true;
  getContext?.().then(context => {
    if (!context.cloudId || !context.accountId || !context.extension?.project?.id) return;
    savedKey = `changelens:changes-view:${context.cloudId}:${context.accountId}:${context.extension.project.id}`;
    saveView.disabled = false;
    const saved = localStorage.getItem(savedKey);
    if (!filter && filters.some(([key]) => key === saved)) setFilter(saved);
  }).catch(() => {});
  const controls = node('div', null, 'workspace-overview-filters');
  controls.append(filterField, saveView);
  triageOutput.before(controls, savedMessage);
  return panel;
}

function journey(invoke, openFeature) {
  let events = [];
  let filter = '';
  let output;
  const types = [
    ['intake', 'Automatic Jira intake', 'getIntakeReceipt', 'Automatic Jira Intake'],
    ['work', 'Jira field history', 'getIssueTimeline', 'Jira Change Timeline'],
    ['evidence', 'Team test evidence', 'getEvidenceReports', 'Team-Reported Test Evidence'],
    ['evidence-checklist', 'Saved checklist', 'getCurrentChecklist', 'Saved Review Checklists'],
    ['deployment', 'Deployment & rollout', 'getReleaseOutcomes', 'Signed Deployment and Rollback Records']
  ];
  const render = () => {
    const list = node('ol');
    const rows = events.filter(event => !filter || event.part === filter);
    for (const event of rows) {
      const item = node('li', null, 'workspace-journey-row');
      item.dataset.category = event.part === 'evidence-checklist' ? 'evidence' : event.part;
      item.append(node('strong', event.label), node('p', event.at), button('Open ' + event.feature, () => openFeature(event.feature)));
      if (event.source) {
        const source = node('details');
        source.append(node('summary', 'Preview source'), node('pre', event.source));
        item.append(source);
      }
      list.append(item);
    }
    output.replaceChildren(node('p', `${rows.length} loaded events`), list);
  };
  const panel = livePanel('Change Journey', 'Load change journey', async () => {
    const outcomes = await Promise.allSettled(types.map(([, , method]) => invoke(method)));
    const unavailable = [];
    events = outcomes.flatMap((result, index) => {
      const [part, label, , feature] = types[index];
      if (result.status !== 'fulfilled') { unavailable.push(label); return []; }
      const data = result.value;
      const entry = (text, at, source) => ({ part, label: text, at, feature, source });
      if (part === 'intake') {
        if (data.status === 'invalid') unavailable.push(label);
        return data.status === 'recorded' ? [entry(`Automatic intake · ${data.receipt.state}`, null,
          `Source: ${data.receipt.origin}`)] : [];
      }
      if (part === 'work') return data.events.map(event => entry(event.changes.map(change => change.field).join(', ') || label, event.created,
        event.changes.map(change => `${change.field}: ${change.before ?? '—'} → ${change.after ?? '—'}`).join('\n')));
      if (part === 'evidence') return data.reports.map(report => entry(label + ' · ' + report.author, report.created, report.text));
      if (part === 'evidence-checklist') {
        if (data.status !== 'found' && data.status !== 'none') unavailable.push(label);
        return data.status === 'found' ? [entry(label + ' · ' + data.author, data.created, data.checks.map(check => `${checkTitle(check.name)} · ${check.status}`).join('\n'))] : [];
      }
      if (data.partial) unavailable.push('Additional deployment records');
      return data.rows.map(event => entry(event.kind.replaceAll('-', ' ') + ' · ' + (event.status || 'recorded'), event.at));
    }).sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
    render();
    return unavailable.length ? `Some sources unavailable (${unavailable.join(', ')})` : 'Recent records loaded';
  });
  output = panel.lastElementChild;
  output.before(select('Event source', [['', 'All sources'], ...types.map(([id, title]) => [id, title])], value => {
    filter = value;
    render();
  }));
  return panel;
}

function reviewLineage(readiness, openFeature, openSource) {
  const chain = node('ol', null, 'workspace-lineage');
  const entries = [
    ['release', 'Approval', readiness.approval ? timeLabel(readiness.approval.at) : 'Current snapshot has no recorded approval', 'Release Approval Snapshots'],
    ['evidence', 'Checklist', readiness.checks?.commentId ? `Jira comment ${readiness.checks.commentId}` : 'Checklist snapshot unavailable', 'Saved Review Checklists'],
    ['integrations', 'Bitbucket run', readiness.target?.runId ?? 'Run unavailable', 'Bitbucket Pipelines Test Evidence'],
    ['work', 'Commit', readiness.target?.commit ?? 'Commit unavailable', 'Release Readiness Dashboard'],
    ['deployment', 'Artifact', readiness.artifact?.subject?.artifact || readiness.target?.artifact || 'Artifact unavailable', 'Artifact-Bound Release Passport']
  ];
  for (const [part, title, value, feature] of entries) {
    const step = node('li', null, 'workspace-journey-row');
    step.dataset.category = part;
    step.append(button(title, () => openFeature(feature)), node('p', value));
    if (title === 'Bitbucket run' && readiness.ci?.link && openSource) {
      const source = button('Open original Bitbucket run', () => openSource(readiness.ci.link).catch(() => {
        source.textContent = 'Could not open Bitbucket run';
      }));
      step.append(source);
    }
    chain.append(step);
  }
  return chain;
}

function compareApproval(current, invoke) {
  const section = node('details');
  section.append(node('summary', 'Compare with my saved approval'));
  const help = node('p');
  help.setAttribute('role', 'status');
  const output = node('div');
  const load = button('Load previous approval', async () => {
    load.disabled = true;
    help.textContent = 'Loading your approval records…';
    try {
      const records = await invoke('exportReleaseApprovals');
      const previous = [...records.rows].sort((a,b) => Date.parse(b.at) - Date.parse(a.at))
        .find(approval => approval.at !== current.approval?.at)?.snapshot;
      if (!previous) {
        output.replaceChildren();
        help.textContent = records.partial ? 'No earlier approval in the returned records.' : 'No earlier approval available for your account.';
        return;
      }
      const grid = table(['Field','Previously approved','Current target']);
      const beforeTarget = previous.target ?? previous;
      const afterTarget = current.target;
      for (const [label, before, after] of [
        ['Commit', beforeTarget.commit, afterTarget?.commit],
        ['Environment', previous.environment, current.environment],
        ['Checklist comment', previous.checks?.commentId, current.checks?.commentId],
        ['CI evidence', previous.ci?.status, current.ci?.status],
        ['Consumer readiness', previous.consumers?.status, current.consumers?.status],
        ['Pact compatibility', previous.pact?.status, current.pact?.status],
        ['Artifact', previous.artifact?.subject?.artifact || beforeTarget.artifact, current.artifact?.subject?.artifact || afterTarget?.artifact]
      ]) {
        if (before === after) continue;
        row(grid.body,[label, before || 'Unavailable', after || 'Unavailable']);
      }
      output.replaceChildren(grid.wrapper);
      help.textContent = grid.body.rows.length ? 'Changed values from the latest earlier approval available to you.' : 'These fields match the earlier approval.';
    } catch { help.textContent = 'Could not load your previous approval. Check Jira and Bitbucket access.'; }
    finally { load.disabled = false; }
  });
  section.append(load, help, output);
  return section;
}

function releaseReview(invoke, openFeature, openSource) {
  return livePanel('Release review summary', 'Load readiness summary', async output => {
    const readiness = await invoke('getReleaseReadiness');
    const grid = table(['Check', 'State', 'Details']);
    const stateRows = [
      ['Jira checklist', readiness.checks, 'Saved Review Checklists'],
      ['Bitbucket Pipelines', readiness.ci, 'Bitbucket Pipelines Test Evidence'],
      ['Consumer readiness', readiness.consumers, 'Consumer Readiness'],
      ['Pact contracts', readiness.pact?.mode === 'off' ? { status: 'Off' } : readiness.pact, 'Pact Consumer Compatibility'],
      ['Artifact provenance', readiness.artifact, 'Artifact-Bound Release Passport']
    ];
    for (const [label, data, feature] of stateRows) {
      row(grid.body, [button(label, () => openFeature(feature)), statusBadge(data?.status),
        data?.reason || data?.message || (data?.reasons ?? []).map(reason =>
          typeof reason === 'string' ? reason : reason.code.replaceAll('-', ' ') + (reason.name ? ' · ' + checkTitle(reason.name) : '')
        ).join(' · ') || '—']);
    }
    const summary = node('p', 'Release state ');
    summary.append(statusBadge(readiness.status), document.createTextNode(` · Owner ${readiness.owner ?? 'unavailable'}`));
    const target = readiness.target;
    const metadata = [
      summary,
      ...((readiness.reasons ?? []).map(reason => node('p', reason)))
    ];
    if (target) metadata.push(node('p', `Environment ${readiness.environment} · Commit ${target.commit}`));
    if (readiness.priorApproval) metadata.push(node('p', 'The current snapshot needs a fresh review. A previous approval exists.'));
    output.replaceChildren(...metadata, grid.wrapper, node('h3', 'Evidence lineage'), reviewLineage(readiness, openFeature, openSource), compareApproval(readiness, invoke));
    return 'Readiness checked for the current target';
  });
}

function impactMap(invoke, openIssue) {
  let data;
  let output;
  let direction = '';
  let includeSecondHop = false;
  function paint() {
    if (!data) return;
    const visible = new Map(data.nodes.map(item => [item.key, item]));
    const items = data.edges.filter(edge => (includeSecondHop || edge.depth === 1) && (!direction || edge.direction === direction));
    const map = node('ul', null, 'workspace-impact-paths');
    const issue = key => {
      const item = visible.get(key);
      if (item?.status !== 'available') return node('span', key + ' · Unavailable');
      const link = button(key, () => openIssue(key).catch(() => { link.textContent = key + ' · Could not open'; }));
      return link;
    };
    for (const edge of items) {
      const item = node('li', null, 'workspace-impact-path');
      item.append(issue(edge.from), node('span', edge.relationship || 'Jira relationship unavailable'), issue(edge.to));
      const details = node('details');
      details.append(node('summary', 'Relationship record'), node('p',
        `Jira issue link · ${edge.relationshipType || 'Unknown type'} · ${edge.direction} · Hop ${edge.depth}`));
      item.append(details);
      map.append(item);
    }
    output.replaceChildren(node('p', `${items.length} visible relationships from ${data.rootKey} · Coverage partial`),
      node('p', 'Coverage limits: ' + data.scope.reasons.join(', ')), map);
  }
  const panel = livePanel('Jira dependency map', 'Load Jira issue links', async () => {
    data = await invoke('discoverLinkedCandidates');
    paint();
    return 'Jira issue links checked';
  });
  output = panel.lastElementChild;
  const filters = node('div', null, 'workspace-overview-filters');
  const depth = node('input');
  depth.type = 'checkbox';
  depth.addEventListener('change', () => { includeSecondHop = depth.checked; paint(); });
  const label = node('label');
  label.append(depth, document.createTextNode(' Include second hop'));
  filters.append(select('Jira link direction', [['','All directions'], ['inward','Incoming'], ['outward','Outgoing']], value => {
    direction = value;
    paint();
  }), label);
  output.before(filters);
  return panel;
}

function impactMatrix(invoke, openIssue, openFeature) {
  return livePanel('Consumer impact matrix', 'Load impact matrix', async output => {
    const data = await invoke('getConsumerReadiness');
    const grid = table(['Linked Jira issue', 'Relationship', 'Impact', 'Owner', 'Readiness']);
    for (const item of data.rows) {
      const key = item.availability === 'available'
        ? button(item.key, () => openIssue(item.key).catch(() => {})) : item.key;
      row(grid.body, [key, item.labels.join(', ') || 'Unknown', item.impact || 'Unknown', item.owner || 'Unknown', item.readiness || 'Unknown']);
    }
    output.replaceChildren(node('p', `${data.rows.length} of ${data.observed} direct links shown`), grid.wrapper,
      button('Open Consumer Impact Mapping', () => openFeature('Consumer Impact Mapping')));
    return 'Linked Jira records checked';
  });
}

function compareIssues(invoke, openIssue) {
  const panel = node('details', null, 'workspace-live-overview');
  panel.append(node('summary', 'Compare Jira work items'));
  const form = node('form');
  const left = node('input');
  const right = node('input');
  for (const [title, input] of [['First issue key', left], ['Second issue key', right]]) {
    const label = node('label', title);
    input.required = true;
    input.maxLength = 66;
    label.append(input);
    form.append(label);
  }
  const differences = node('input');
  differences.type = 'checkbox';
  const differenceLabel = node('label');
  differenceLabel.append(differences, document.createTextNode(' Differences only'));
  const submit = node('button', 'Compare visible Jira fields');
  submit.type = 'submit';
  const status = node('p');
  status.setAttribute('role', 'status');
  const output = node('div');
  let comparison;
  function paint() {
    if (!comparison) return;
    const [first, second] = comparison;
    const grid = table(['Field', first.key, second.key]);
    for (const [label, field] of [['Summary','summary'], ['Status','status'], ['Owner','assignee'], ['Attachments','attachmentCount']]) {
      if (differences.checked && first[field] === second[field]) continue;
      row(grid.body, [label, String(first[field] ?? 'Unavailable'), String(second[field] ?? 'Unavailable')]);
    }
    output.replaceChildren(grid.wrapper);
    for (const issue of comparison) output.append(button('Open ' + issue.key, () => openIssue(issue.key).catch(() => {
      status.textContent = 'Could not open the Jira issue.';
    })));
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const keys = [left.value, right.value].map(text => text.trim().toUpperCase());
    if (new Set(keys).size !== 2 || !keys.every(key => /^[A-Z][A-Z0-9_]*-\d+$/.test(key))) {
      status.textContent = 'Enter two different Jira issue keys.';
      return;
    }
    submit.disabled = true;
    status.textContent = 'Loading issue fields…';
    output.replaceChildren();
    comparison = null;
    try {
      const results = await Promise.all(keys.map(key => invoke('lookupReportedIssue', { issueKey: key })));
      if (results.some(result => result.status !== 'found')) throw new Error('Issue unavailable');
      comparison = results.map(result => result.issue);
      paint();
      status.textContent = 'Visible Jira fields loaded.';
    } catch { status.textContent = 'Could not compare both issues. Check your Jira access.'; }
    finally { submit.disabled = false; }
  });
  differences.addEventListener('change', paint);
  form.append(differenceLabel, submit);
  panel.append(form, status, output);
  return panel;
}

function integrationHealth(invoke, openFeature) {
  return livePanel('Integration status', 'Check configured integrations', async output => {
    const tests = [
      ['Jira automatic intake', 'getIntakeConfig', 'Automatic Jira Intake'],
      ['Bitbucket release connection', 'checkReleaseConnection', 'Guided Release Readiness Setup']
    ];
    const results = await Promise.allSettled(tests.map(([, method]) => invoke(method)));
    const grid = table(['Integration', 'Status', 'Next step']);
    tests.forEach(([name, , feature], index) => {
      const result = results[index];
      const status = result.status === 'fulfilled' ? result.value.message ||
        (result.value.status === 'configured' ? (result.value.config?.enabled ? 'Enabled' : 'Off') : 'Setup required') : 'Unavailable';
      row(grid.body, [name, status, button('Open settings', () => openFeature(feature))]);
    });
    row(grid.body, ['Confluence', 'Check with a page ID', button('Open page reader', () => openFeature('Confluence Page Reader'))]);
    row(grid.body, ['Postmark', 'Review email setup and receipts', button('Open email recovery', () => openFeature('Email Intake Recovery'))]);
    output.replaceChildren(grid.wrapper);
    return 'Integration checks completed';
  });
}

export function makeWorkspaceOverview({ surface, invoke, openIssue, openFeature, openSource, getContext }) {
  const overview = node('section', null, 'workspace-overview-tools');
  if (surface === 'project') overview.append(projectTriage(invoke, openIssue, getContext), compareIssues(invoke, openIssue), integrationHealth(invoke, openFeature));
  else overview.append(journey(invoke, openFeature), impactMap(invoke, openIssue), impactMatrix(invoke, openIssue, openFeature), releaseReview(invoke, openFeature, openSource));
  return overview;
}


