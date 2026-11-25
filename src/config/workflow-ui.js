function field(label, control) {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  wrapper.append(control);
  return wrapper;
}

export function mountWorkflowSettings(anchor, invoke) {
  const section = document.createElement('section');
  section.id = 'workflow-settings';
  section.className = 'work-overview';
  const title = document.createElement('h2');
  title.textContent = 'Project workflow rules';
  const help = document.createElement('p');
  help.textContent = 'Project admins can set default owners and subtasks for new ChangeLens reports, and choose who can record release decisions.';
  const form = document.createElement('form');
  const rows = document.createElement('div');
  const approvers = document.createElement('textarea');
  approvers.maxLength = 2600;
  const add = document.createElement('button');
  add.type = 'button';
  add.textContent = 'Add service rule';
  const save = document.createElement('button');
  save.type = 'submit';
  save.textContent = 'Save workflow settings';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  form.append(rows, add, field('Release approver Jira account IDs (one per line)', approvers), save);
  section.append(title, help, form, status);
  anchor.after(section);

  let types = [];
  function addRule(rule = {}) {
    if (rows.children.length >= 10) {
      status.textContent = 'The project can have up to ten service rules.';
      return;
    }
    const row = document.createElement('fieldset');
    const service = document.createElement('input');
    service.name = 'service';
    service.maxLength = 200;
    service.required = true;
    service.value = rule.service ?? '';
    const owner = document.createElement('input');
    owner.name = 'owner';
    owner.maxLength = 128;
    owner.value = rule.owner ?? '';
    const type = document.createElement('select');
    type.name = 'subtaskType';
    type.add(new Option('Choose type if creating subtasks', ''));
    for (const option of types) type.add(new Option(option.name, option.id));
    if (rule.subtaskType && !types.some(option => option.id === rule.subtaskType)) {
      type.add(new Option('Previously configured type is unavailable', rule.subtaskType));
    }
    type.value = rule.subtaskType ?? '';
    const tasks = document.createElement('textarea');
    tasks.name = 'tasks';
    tasks.maxLength = 770;
    tasks.value = (rule.tasks ?? []).join('\n');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove rule';
    remove.addEventListener('click', () => row.remove());
    row.append(field('Affected service', service), field('Default owner Jira account ID (optional)', owner),
      field('Jira subtask type', type), field('Automatic subtasks (up to three, one per line)', tasks), remove);
    rows.append(row);
  }

  const lines = value => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  add.disabled = save.disabled = true;
  status.textContent = 'Loading workflow settings…';
  Promise.all([invoke('getWorkflowSettings'), invoke('getSubtaskTypes')]).then(([settings, subtaskTypes]) => {
    types = subtaskTypes;
    for (const rule of settings.rules) addRule(rule);
    approvers.value = settings.approvers.join('\n');
    add.disabled = save.disabled = false;
    status.textContent = '';
  }).catch(() => { status.textContent = 'Could not load workflow settings. Reload the project page to retry.'; });

  add.addEventListener('click', () => addRule());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled) return;
    const rules = [...rows.children].map(row => {
      const value = name => row.querySelector(`[name="${name}"]`).value.trim();
      return { service: value('service'), owner: value('owner'), subtaskType: value('subtaskType'), tasks: lines(value('tasks')) };
    });
    save.disabled = true;
    try {
      const result = await invoke('saveWorkflowSettings', { rules, approvers: lines(approvers.value) });
      status.textContent = result.status === 'saved' ? 'Workflow settings saved.' : result.message;
    } catch (error) {
      status.textContent = error.message || 'Could not confirm the save. Reload to check.';
    } finally { save.disabled = false; }
  });
}
