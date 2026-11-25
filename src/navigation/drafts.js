/** Explicit, tab-scoped drafts. The Jira workflows still own validation and saving. */
export function mountWorkspaceDraft(form, { getContext, name, read, restore, canRestore = () => true }) {
  const controls = document.createElement('details');
  controls.className = 'workspace-draft';
  const heading = document.createElement('summary');
  heading.textContent = 'Draft options';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const makeButton = label => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'workspace-secondary';
    button.textContent = label;
    button.disabled = true;
    return button;
  };
  const keep = makeButton('Keep draft in this tab');
  const reload = makeButton('Restore tab draft');
  const discard = makeButton('Discard tab draft');
  const inspect = makeButton('Compare draft');
  const comparison = document.createElement('div');
  controls.append(heading, keep, reload, inspect, discard, status, comparison);
  form.after(controls);
  let key;
  function stored() {
    if (!key) return null;
    try {
      const value = JSON.parse(sessionStorage.getItem(key) || 'null');
      return value?.version === 1 ? value : null;
    } catch { return null; }
  }
  function showAvailable() {
    const available = Boolean(stored());
    reload.disabled = !available;
    discard.disabled = !available;
    inspect.disabled = !available;
  }
  getContext().then(context => {
    const scope = context.extension?.issue?.id ?? context.extension?.project?.id;
    if (!scope || !context.accountId || !context.cloudId) return;
    key = `changelens-tab-draft:${context.cloudId}:${context.accountId}:${scope}:${name}`;
    keep.disabled = false;
    showAvailable();
    if (stored()) status.textContent = 'A draft is available in this browser tab.';
  }).catch(() => {});
  const unsaved = () => { heading.textContent = 'Draft options · Unsaved changes'; status.textContent = 'Unsaved changes'; };
  form.addEventListener('input', unsaved);
  form.addEventListener('change', unsaved);
  keep.addEventListener('click', () => {
    if (!key || !canRestore()) return;
    try {
      const value = JSON.stringify({version:1, payload:read()});
      if (value.length > 150000) throw new Error('Draft too large');
      sessionStorage.setItem(key, value);
      status.textContent = 'Draft kept in this browser tab.';
      showAvailable();
    } catch { status.textContent = 'Could not keep the draft in this tab.'; }
  });
  reload.addEventListener('click', () => {
    const value = stored();
    if (!value || !canRestore()) {
      status.textContent = 'Wait for the latest Jira fields before restoring.';
      return;
    }
    try {
      status.textContent = restore(value.payload) || 'Draft restored. Review and save when ready.';
      comparison.replaceChildren();
    } catch { status.textContent = 'Could not restore this draft.'; }
  });
  inspect.addEventListener('click', () => {
    const draft = stored();
    if (!draft) return;
    const columns = [ ['Current form', read()], ['Tab draft', draft.payload] ];
    comparison.replaceChildren(...columns.map(([title, value]) => {
      const section = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = title;
      const details = document.createElement('pre');
      details.textContent = JSON.stringify(value, null, 2);
      section.append(heading, details);
      return section;
    }));
  });
  function clear(message = '') {
    heading.textContent = 'Draft options';
    try { if (key) sessionStorage.removeItem(key); } catch { /* Storage may be disabled. */ }
    comparison.replaceChildren();
    status.textContent = message;
    showAvailable();
  }
  discard.addEventListener('click', () => clear('Tab draft discarded.'));
  return { clear };
}
