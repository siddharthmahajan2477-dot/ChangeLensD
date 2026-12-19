import { setDisplayText, checkTitle } from '../navigation/display-values.js';
import { reportButtons, reportLines } from '../navigation/report-download.js';
import { incidentProofStatus, proofStatus } from './proof-status.js';
import {reportPresentation} from '../navigation/report-presentation.js';
import { inlineConfirmation } from '../navigation/confirmation.js';

function node(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) setDisplayText(element,text);
  return element;
}
function input(form, name, title, options = {}) {
  const label = node('label', title);
  const control = node('input');
  control.name = name;
  Object.assign(control, { required: true }, options);
  label.append(control);
  form.append(label);
  return control;
}
function button(parent, title, handler) {
  const control = node('button', title);
  control.type = 'button';
  control.addEventListener('click', handler);
  parent.append(control);
  return control;
}
function liveStatus() {
  const status = node('p');
  status.setAttribute('role', 'status');
  return status;
}
async function busy(control, status, operation) {
  if (control.disabled) return;
  control.disabled = true;
  status.textContent = 'Working…';
  try { await operation(); }
  catch (error) { status.textContent = error.message || 'Could not complete this action.'; }
  finally { control.disabled = false; }
}
function place(anchor, title) {
  const panel = node('section');
  panel.className = 'work-overview release-readiness';
  panel.append(node('h2', title));
  anchor.after(panel);
  return panel;
}

export function mountReleaseSetup(anchor, invoke, {embedded = false} = {}) {
  const panel = place(anchor, 'Release Readiness setup');
  if (!embedded) panel.id = 'release-setup';
  const steps = node('ol');
  for (const step of [
    'Configure project approvers in Project workflow rules.',
    'Save the required check names in Project checklist template.',
    'Choose a CI provider and save the release policy below.',
    'Run the connection check, then save the exact commit and CI run identifiers on the Jira issue.'
  ]) steps.append(node('li', step));
  const settings = node('details');
  settings.append(node('summary', 'Project release policy'));
  const form = node('form');
  const providerLabel = node('label', 'CI provider');
  const provider = node('select');
  provider.name = 'provider';
  provider.add(new Option('Bitbucket Pipelines', 'bitbucket'));
  provider.add(new Option('GitHub Actions', 'github'));
  providerLabel.append(provider);
  form.append(providerLabel);
  const fields = {
    provider,
    workspace: input(form, 'workspace', 'Bitbucket workspace slug'),
    repository: input(form, 'repository', 'Repository slug'),
    repoUuid: input(form, 'repoUuid', 'Bitbucket repository UUID'),
    githubRepoId: input(form, 'githubRepoId', 'GitHub repository ID', { inputMode: 'numeric' }),
    githubJobName: input(form, 'githubJobName', 'Required GitHub job name'),
    branch: input(form, 'branch', 'Release branch'),
    environment: input(form, 'environment', 'Release environment'),
    selector: input(form, 'selector', 'Custom pipeline for this environment'),
    stepName: input(form, 'stepName', 'Required CI test step name'),
    configSource: input(form, 'configSource', 'Configuration source reported by a trusted repository run'),
    minTests: input(form, 'minTests', 'Minimum passing tests', { type: 'number', min: '1', max: '100000', value: '1' }),
    maxAgeHours: input(form, 'maxAgeHours', 'Maximum evidence age (hours)', { type: 'number', min: '1', max: '168', value: '24' }),
    requireConsumerReview: input(form, 'requireConsumerReview', 'Require a review for every direct Jira link', { type: 'checkbox', required: false, checked: true })
  };
  const passportEnabled = input(form, 'passportEnabled', 'Require an artifact-bound Release Passport', { type: 'checkbox', required: false });
  fields.passportEnabled = passportEnabled;
  fields.buildKey = input(form, 'buildKey', 'Build signing public key (required for signed reports or Passport)', { maxLength: 256, required: false });
  const trustKeys = [
    ['deploymentKey', 'Deployment signing public key'],
    ['rolloutKey', 'Rollout signing public key']
  ].map(([name, label]) => {
    const key = input(form, name, label, { maxLength: 256 });
    fields[name] = key;
    return key;
  });
  const syncTrust = () => {
    const github = provider.value === 'github';
    fields.buildKey.disabled = fields.buildKey.parentElement.hidden = github && !passportEnabled.checked;
    fields.buildKey.required = !passportEnabled.disabled && passportEnabled.checked;
    for (const key of trustKeys) {
      key.disabled = passportEnabled.disabled || !passportEnabled.checked;
      key.required = !key.disabled;
      key.parentElement.hidden = key.disabled;
    }
  };
  syncTrust();
  passportEnabled.addEventListener('change', syncTrust);
  const pactLabel = node('label', 'Pact compatibility mode');
  const pactMode = node('select');
  pactMode.name = 'pactMode';
  for (const [label, value] of [['Off', 'off'], ['Advisory', 'advisory'], ['Required for approval', 'required']]) {
    pactMode.add(new Option(label, value));
  }
  pactLabel.append(pactMode);
  form.append(pactLabel);
  const pactEnvironment = input(form, 'pactEnvironment', 'Pact Broker environment name', { maxLength: 100 });
  fields.pactMode = pactMode;
  fields.pactEnvironment = pactEnvironment;
  function syncPactFields() {
    const enabled = pactMode.value !== 'off';
    pactEnvironment.required = enabled;
    pactEnvironment.disabled = !enabled;
  }
  syncPactFields();
  pactMode.addEventListener('change', syncPactFields);
  const save = node('button', 'Save release policy');
  save.type = 'submit';
  save.disabled = true;
  form.append(save);
  settings.append(form);
  const status = liveStatus();
  panel.append(steps, settings, status);
  button(panel, 'Test saved CI connection', event => busy(event.currentTarget, status, async () => {
    const result = await invoke('checkReleaseConnection');
    status.textContent = result.message;
  }));
  function syncProvider() {
    const github = provider.value === 'github';
    for (const name of ['repoUuid', 'configSource', 'minTests']) {
      fields[name].disabled = fields[name].parentElement.hidden = github;
    }
    for (const name of ['githubRepoId', 'githubJobName']) {
      fields[name].disabled = fields[name].parentElement.hidden = !github;
    }
    fields.workspace.parentElement.firstChild.textContent = github ? 'GitHub organization or user' : 'Bitbucket workspace slug';
    fields.selector.parentElement.firstChild.textContent = github ? 'GitHub workflow ID' : 'Custom pipeline for this environment';
    syncTrust();
  }
  provider.addEventListener('change', syncProvider);
  syncProvider();
  invoke('getReleasePolicy').then(({ policy, oauthEnabled }) => {
    if (policy) for (const [name, control] of Object.entries(fields)) {
      if (control.type === 'checkbox') control.checked = policy[name] === true;
      else control.value = policy[name] ?? (name === 'provider' ? 'bitbucket' : name === 'minTests' ? '1' : '');
    }
    syncPactFields();
    syncProvider();
    status.textContent = provider.value === 'github'
      ? 'GitHub evidence uses a project-bound Forge credential. Test the saved connection.'
      : oauthEnabled ? 'Bitbucket OAuth is enabled. Test your connection.' : 'Bitbucket OAuth setup is pending.';
    save.disabled = false;
  }).catch(() => { status.textContent = 'Could not load release policy. Reload and check Jira access.'; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    void busy(save, status, async () => {
      const payload = Object.fromEntries(new FormData(form));
      payload.requireConsumerReview = fields.requireConsumerReview.checked;
      payload.passportEnabled = !fields.passportEnabled.disabled && fields.passportEnabled.checked;
      await invoke('saveReleasePolicy', payload);
      status.textContent = 'Release policy saved. Run the connection check.';
    });
  });
}

export function mountReleaseReadiness(anchor, invoke, router, openChecklist) {
  const panel = place(anchor, 'Release Readiness');
  panel.id = 'release-readiness';
  panel.append(node('p', 'Review the saved commit, required CI evidence, Jira checklist and consumer readiness before approving.'));
  const status = liveStatus();
  const resultPanel = node('div');
  const targetForm = node('form');
  targetForm.hidden = true;
  const fields = {
    commit: input(targetForm, 'commit', 'Full commit SHA', { maxLength: 40 }),
    runId: input(targetForm, 'runId', 'Bitbucket pipeline UUID', { maxLength: 38 }),
    stepId: input(targetForm, 'stepId', 'Bitbucket step UUID', { maxLength: 38 }),
    pullRequest: input(targetForm, 'pullRequest', 'GitHub pull request number (optional)', { required: false, inputMode: 'numeric', maxLength: 16 })
  };
  const artifact = input(targetForm, 'artifact', 'Artifact digest (sha256:…)', { maxLength: 71, required: false, disabled: true });
  fields.artifact = artifact;
  artifact.parentElement.hidden = true;
  const attestationLabel = node('label', 'Signed build attestation');
  const attestation = node('textarea');
  attestation.name = 'buildAttestation';
  attestation.maxLength = 12000;
  attestation.disabled = true;
  attestationLabel.hidden = true;
  attestationLabel.append(attestation);
  targetForm.append(attestationLabel);
  const save = node('button', 'Save release target');
  save.type = 'submit';
  targetForm.append(save);
  panel.append(status, resultPanel, targetForm);
  let last;
  button(panel, 'Start evidence review', event => busy(event.currentTarget, status, async () => {
    if (event.isTrusted !== true) return;
    await invoke('recordEvidenceReviewStart');
    status.textContent = 'Evidence review start recorded for the saved candidate.';
  }));
  const refresh = button(panel, 'Load release readiness', event => busy(event.currentTarget, status, async () => {
    last = null;
    confirmApproval.reset();
    approve.hidden = true;
    print.hidden = true;
    issuePassport.hidden = true;
    passportText.hidden = true;
    passportText.value = '';
    resultPanel.replaceChildren();
    const view = await invoke('getReleaseReadiness');
    targetForm.hidden = !view.canEdit;
    const github = view.provider === 'github';
    fields.runId.parentElement.firstChild.textContent = github ? 'GitHub Actions run ID' : 'Bitbucket pipeline UUID';
    fields.stepId.parentElement.firstChild.textContent = github ? 'GitHub Actions job ID' : 'Bitbucket step UUID';
    fields.pullRequest.disabled = fields.pullRequest.parentElement.hidden = !github;
    if (!view.target) for (const control of Object.values(fields)) control.value = '';
    artifact.disabled = attestation.disabled = !view.passportEnabled;
    artifact.required = attestation.required = view.passportEnabled;
    artifact.parentElement.hidden = attestationLabel.hidden = !view.passportEnabled;
    if (view.target) for (const [name, control] of Object.entries(fields)) control.value = view.target[name] ?? '';
    paint(view);
  }));
  const approve = button(panel, 'Approve this snapshot', event => busy(event.currentTarget, status, async () => {
    if (event.isTrusted !== true || !last?.canApprove || !last.digest) return;
    if (!confirmApproval.confirm(last.digest, () => {
      status.textContent = `Approve commit ${last.target?.commit ?? 'unavailable'} for ${last.environment ?? 'this release environment'}? Select Confirm to record the decision.`;
    })) return;
    const result = await invoke('approveReleaseSnapshot', { digest: last.digest });
    if (result.status === 'denied') {
      confirmApproval.reset();
      approve.hidden = true;
      status.textContent = result.reason;
      return;
    }
    last = null;
    approve.hidden = true;
    print.hidden = true;
    setDisplayText(status, `Approval recorded at ${result.at}.`);
  }));
  approve.hidden = true;
  const confirmApproval = inlineConfirmation(approve);
  const print = button(panel, 'Print release review', () => {
    if (!last) return;
    const copy = resultPanel.cloneNode(true);
    for (const control of copy.querySelectorAll('button')) control.replaceWith(document.createTextNode(control.textContent));
    const report = node('article');
    report.className = 'release-review-print';
    report.append(node('h1', 'ChangeLens release review'), node('p', `Release status: ${last.status}`),
      node('p', `Printed ${new Date().toLocaleString()}`), copy);
    document.body.append(report);
    try { window.print(); }
    finally { report.remove(); }
  });
  print.hidden = true;
  const passportText = node('textarea');
  passportText.hidden = true;
  passportText.readOnly = true;
  passportText.setAttribute('aria-label', 'Signed release passport');
  const issuePassport = button(panel, 'Issue signed Release Passport', event => busy(event.currentTarget, status, async () => {
    const result = await invoke('issueReleasePassport', { digest: last?.digest });
    passportText.hidden = false;
    passportText.value = result.passport;
    passportText.select();
    setDisplayText(status, `Passport expires ${result.expiresAt}. Give it to the deployment job for digest verification.`);
  }));
  issuePassport.hidden = true;
  panel.append(passportText);
  const pack = node('textarea');
  pack.hidden = true;
  pack.readOnly = true;
  pack.setAttribute('aria-label', 'Release evidence pack JSON');
  panel.append(pack);
  let packData, packProof = proofStatus.unavailable;
  const resetPack = reportButtons(panel, 'ChangeLens release evidence', () => packData, snapshot => {
    const lines = reportLines('ChangeLens release evidence', snapshot);
    lines.splice(1, 0, 'Current Jira issue incident proof · ' + packProof);
    return reportPresentation('workspace', { lines });
  });
  button(panel, 'Download my approval records', event => busy(event.currentTarget, status, async () => {
    packData = undefined;
    resetPack();
    const [data, proof] = await Promise.all([
      invoke('exportReleaseApprovals'), invoke('getChangeSummaryCriteria').catch(() => null)
    ]);
    packProof = incidentProofStatus(proof?.criteria, proof?.maxAgeHours);
    if (!data.rows.length) { status.textContent = 'No approval records found for your account on this issue.'; return; }
    packData = data;
    const json = JSON.stringify(data, null, 2);
    pack.hidden = false;
    pack.value = json;
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = node('a');
    link.href = url;
    link.download = 'changelens-release-evidence.json';
    panel.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = data.partial ? 'Evidence pack prepared. The record scan was limited.' : 'Evidence pack prepared. Copy the JSON shown if the download is blocked.';
  }));
  targetForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!targetForm.reportValidity()) return;
    void busy(save, status, async () => {
      await invoke('saveReleaseTarget', Object.fromEntries(new FormData(targetForm)));
      last = null;
      approve.hidden = true;
      print.hidden = true;
      issuePassport.hidden = true;
      passportText.hidden = true;
      passportText.value = '';
      attestation.value = '';
      resultPanel.replaceChildren();
      status.textContent = 'Release target saved. Load readiness to review the new snapshot.';
    });
  });

  function paint(view) {
    last = view;
    print.hidden = false;
    approve.hidden = !view.canApprove;
    issuePassport.hidden = !view.canIssuePassport;
    status.textContent = view.status === 'blocked'
      ? 'Release blocked — ' + (view.approvalBlockers?.length ?? view.checks?.reasons?.length ?? 0) + ' checks still outstanding'
      : 'Release status: ' + view.status + '.';
    if (view.approvalDenial) resultPanel.append(node('p', view.approvalDenial));
    if (view.target) resultPanel.append(node('p', `Commit ${view.target.commit} · Environment ${view.environment} · Owner ${view.owner ?? 'unassigned'}`));
    if (view.policyVersion) resultPanel.append(node('p', `Policy ${view.policyVersion.slice(0, 12)}`));
    for (const reason of view.reasons ?? []) resultPanel.append(node('p', reason));
    if (view.artifact && view.artifact.status !== 'disabled') {
      resultPanel.append(node('h3', 'Artifact provenance'));
      resultPanel.append(node('p', view.artifact.status === 'ready'
        ? `Build signature verified · ${view.artifact.subject.artifact}`
        : view.artifact.reason));
    }
    if (view.ci) {
      const github = view.ci.provider === 'github';
      resultPanel.append(node('h3', github ? 'GitHub Actions' : 'Bitbucket Pipelines'), node('p', `Evidence: ${view.ci.status}`));
      if (github && view.ci.testStep) resultPanel.append(node('p', `Passed: ${view.ci.jobName} / ${view.ci.testStep}`));
      if (view.ci.counts) resultPanel.append(node('p', `${view.ci.counts.passed} passed · ${view.ci.counts.failed} failed · ${view.ci.counts.total} reported`));
      if (view.ci.link) button(resultPanel, github ? 'Open GitHub Actions run' : 'Open Bitbucket run',
        () => router.open(view.ci.link).catch(() => { status.textContent = 'Could not open the CI run.'; }));
      if (view.ci.pullRequestLink) button(resultPanel, 'Open linked GitHub pull request',
        () => router.open(view.ci.pullRequestLink).catch(() => { status.textContent = 'Could not open the GitHub pull request.'; }));
      for (const reason of view.ci.reasons) resultPanel.append(node('p', reason));
      if (view.ci.recovery?.link) {
        button(resultPanel, 'Open required CI step', () => router.open(view.ci.recovery.link).catch(() => {
          status.textContent = 'Could not open the Bitbucket step. Check access to the repository.';
        }));
      } else if (view.canEdit && (view.ci.recovery || view.ci.reasons.some(reason => reason.startsWith('The branch moved.')))) {
        button(resultPanel, 'Review release target', () => fields.commit.focus());
      }
    }
    if (view.checks) {
      resultPanel.append(node('h3', 'Required Jira checklist'), node('p', `${view.checks.total} checks · ${view.checks.status}`));
      if (openChecklist && view.checks.reasons.some(({ code }) => code === 'checklist-target-mismatch')) {
        button(resultPanel, 'Open saved review checklist', openChecklist);
      }
      for (const { code, name } of view.checks.reasons) resultPanel.append(node('p', code.replaceAll('-', ' ') + (name ? `: ${checkTitle(name)}` : '')));
    }
    if (view.consumers) {
      resultPanel.append(node('h3', 'Consumer readiness'), node('p', view.consumers.reason ?? view.consumers.status));
      for (const row of view.consumers.rows) {
        const detail = node('p', `${row.state} · ${row.owner ?? 'owner unavailable'} `);
        button(detail, row.key, () => router.open(`/browse/${encodeURIComponent(row.key)}`).catch(() => { status.textContent = 'Could not open the consumer issue.'; }));
        resultPanel.append(detail);
      }
    }
    if (view.pact && view.pact.mode !== 'off') {
      resultPanel.append(node('h3', 'Pact contract compatibility'),
        node('p', `${view.pact.mode} · ${view.pact.status}${view.pact.environment ? ` · ${view.pact.environment}` : ''}`),
        node('p', view.pact.message));
      for (const row of view.pact.rows) {
        const entry = node('p', `${row.name} ${row.version} · ${row.relationship} · ${row.status}${row.owner ? ` · Owner: ${row.owner}` : ''}`);
        if (row.status === 'failed') entry.append(document.createTextNode(' · Review the failing contract and coordinate with the affected team.'));
        if (row.status === 'unknown') entry.append(document.createTextNode(' · Check the deployment record and publish verification for this exact version.'));
        if (row.issueKey) button(entry, row.issueKey, () => router.open(`/browse/${encodeURIComponent(row.issueKey)}`).catch(() => {
          status.textContent = 'Could not open the consumer issue.';
        }));
        if (row.link) button(entry, 'Open Pact verification', () => router.open(row.link).catch(() => {
          status.textContent = 'Could not open the Pact verification.';
        }));
        resultPanel.append(entry);
      }
      if (view.pact.partial) resultPanel.append(node('p', `Displaying ${view.pact.rows.length} of ${view.pact.observed} rows.`));
    }
    if (view.approvalStatus === 'superseded') resultPanel.append(node('p', 'A previous approval exists. Request a fresh review of the current release snapshot.'));
    if (view.approvalStatus === 'missing') resultPanel.append(node('p', 'No approval is recorded for this release snapshot.'));
    if (view.approvalStatus === 'unverifiable') resultPanel.append(node('p', 'Unable to verify approval. Check the approval record before proceeding.'));
    if (view.approval) resultPanel.append(node('p', `Approved on ${view.approval.at}.`));
    if (view.status === 'ready' && !view.approval && !view.canApprove) resultPanel.append(node('p', 'A configured approver other than the target author must approve this snapshot.'));
  }
  const outcomes = node('section');
  outcomes.id = 'post-release';
  const outcomeStatus = liveStatus();
  const outcomeRows = node('div');
  outcomes.append(node('h3', 'Post-release verification'), outcomeStatus, outcomeRows);
  button(outcomes, 'Load deployment and rollout outcomes', event => busy(event.currentTarget, outcomeStatus, async () => {
    outcomeRows.replaceChildren();
    const data = await invoke('getReleaseOutcomes');
    for (const event of data.rows) {
      const row = node('section');
      row.append(node('h4', `${event.kind === 'deployment' ? 'Deployment' : 'Canary analysis'} · ${event.state}`),
        node('p', `${event.at} · ${event.subject.environment} · ${event.subject.artifact}`),
        node('p', `Deployment ${event.deploymentId} · Approval ${event.approval.slice(0, 12)}`),
        node('p', `Release commit · ${event.subject.commit}`));
      if (event.controller) row.append(node('p', `Controller · ${event.controller}`));
      if (event.restored) row.append(node('p', `Restored commit ${event.restored.commit} · Artifact ${event.restored.artifact}`));
      if (event.runUrl) button(row, 'Open controller run', () => router.open(event.runUrl).catch(() => {
        outcomeStatus.textContent = 'Could not open the controller run.';
      }));
      for (const metric of event.metrics) {
        row.append(node('p', `${metric.name}: ${metric.value ?? 'value unavailable'} · ${metric.status}${metric.threshold ? ` · ${metric.threshold}` : ''}`));
      }
      outcomeRows.append(row);
    }
    outcomeStatus.textContent = data.rows.length ? `${data.rows.length} signed outcome(s).${data.partial ? ' Results are limited.' : ''}`
      : 'No signed deployment or rollout outcomes have been received.';
  }));
  panel.append(outcomes);
  refresh.disabled = false;
}
