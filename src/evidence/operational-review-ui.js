import { reviewKinds } from './operational-review.js';

function node(tag, text) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  return element;
}

export function operationalReviewPanel(invoke, appendCommentLink) {
  const panel = node('details');
  panel.append(node('summary', 'Rollback plans and review records'),
    node('p', 'Track non-secret environment differences, rollback plans, temporary exceptions, and vulnerability decisions on this issue. Use the same reference when recording an update.'));
  const form = node('form');
  function field(label, name, tag, properties = {}) {
    const wrapper = node('label', label);
    const control = Object.assign(node(tag), { name }, properties);
    wrapper.append(control);
    form.append(wrapper);
    return control;
  }
  function option(value, label) {
    return Object.assign(node('option', label), { value });
  }
  const kind = field('Review type', 'kind', 'select');
  for (const [key, { label }] of Object.entries(reviewKinds)) kind.append(option(key, label));
  const state = field('Review state', 'state', 'select');
  field('Reference (for example, rollout ID or CVE)', 'reference', 'input', { required: true, maxLength: 100 });
  field('Responsible owner', 'owner', 'input', { required: true, maxLength: 160 });
  field('Plan or decision reason', 'reason', 'textarea', { required: true, maxLength: 1800 });
  const due = field('Review date', 'due', 'input', { type: 'date' });
  const evidence = field('Evidence reference', 'evidence', 'input', { maxLength: 500 });
  const submit = Object.assign(node('button', 'Save operational review as Jira comment'), { type: 'submit' });
  const load = Object.assign(node('button', 'Load operational review history'), { type: 'button' });
  const status = node('p');
  status.setAttribute('role', 'status');
  const historyStatus = node('p');
  historyStatus.setAttribute('role', 'status');
  const output = node('ol');
  function updateRequirements() {
    due.required = kind.value === 'workaround';
    evidence.required = !['planned', 'open', 'investigating'].includes(state.value);
  }
  function updateStates() {
    state.replaceChildren(...Object.entries(reviewKinds[kind.value].states).map(([key, label]) => option(key, label)));
    updateRequirements();
  }
  kind.addEventListener('change', updateStates);
  state.addEventListener('change', updateRequirements);
  updateStates();
  form.append(submit, status);
  panel.append(form, load, historyStatus, output);

  load.addEventListener('click', async () => {
    load.disabled = true;
    historyStatus.textContent = 'Loading visible Jira comments…';
    try {
      const result = await invoke('getOperationalReviews');
      output.replaceChildren(...result.rows.map(record => {
        const row = node('li');
        row.append(node('p', [record.author, record.at && new Date(record.at).toLocaleString()].filter(Boolean).join(' · ')),
          node('pre', record.text));
        appendCommentLink(row, record.commentId);
        return row;
      }));
      historyStatus.textContent = (result.rows.length ? `${result.rows.length} review records shown.` : 'No review records found.') +
        (result.partial ? ' Jira comment coverage is partial.' : '');
    } catch {
      output.replaceChildren();
      historyStatus.textContent = 'Could not load review history. Check your Jira issue access.';
    } finally {
      load.disabled = false;
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (kind.value === 'workaround' && event.isTrusted !== true) return;
    if (submit.disabled || !form.reportValidity()) return;
    submit.disabled = true;
    status.textContent = 'Saving Jira comment…';
    try {
      const record = await invoke('recordOperationalReview', Object.fromEntries(new FormData(form)));
      if (record.status !== 'saved') { status.textContent = record.message; return; }
      status.textContent = 'Review recorded. Reload history to see it with older records.';
      appendCommentLink(status, record.commentId);
      form.reset();
      updateStates();
    } catch (error) {
      status.textContent = error.message || 'Could not confirm the save. Check Jira before trying again.';
    } finally {
      submit.disabled = false;
    }
  });
  return panel;
}
