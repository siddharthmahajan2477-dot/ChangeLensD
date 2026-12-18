import { automationActions } from './automation-mode.js';

function node(tag, text) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  return element;
}

const modes = [
  ['manual', 'Manual', 'Pause the listed automations. Work through Jira actions yourself.'],
  ['automated', 'Automated', 'Run all listed automations for workflows you have configured.'],
  ['custom', 'Custom', 'Choose exactly which of the listed workflows can run automatically.']
];

export function mountAutomationSettings(anchor, invoke) {
  const form = node('form');
  form.className = 'cl-automation-settings';
  const modeGroup = node('fieldset');
  modeGroup.className = 'cl-automation-modes';
  modeGroup.append(node('legend', 'Project mode'));
  const choices = new Map();
  for (const [mode, title, description] of modes) {
    const radio = node('input');
    radio.name = 'automation-mode';
    radio.type = 'radio';
    radio.value = mode;
    const label = node('label');
    const caption = node('span');
    caption.append(node('strong', title), node('small', description));
    label.append(radio, caption);
    choices.set(mode, radio);
    modeGroup.append(label);
  }
  const options = node('fieldset');
  options.append(node('legend', 'Choose automatic actions'));
  const switches = new Map();
  for (const [name, title] of Object.entries(automationActions)) {
    const control = node('input');
    control.type = 'checkbox';
    const label = node('label');
    label.append(control, title);
    switches.set(name, control);
    options.append(label);
  }
  const save = node('button', 'Save project automation mode');
  save.type = 'submit';
  const status = node('p');
  status.setAttribute('role', 'status');
  form.append(modeGroup, options,
    node('p', 'Automation uses each workflow’s existing rules and permissions. Release approvals, rollback approvals, and publishing drafted AI comments require a person.'),
    save, status);
  anchor.append(form);

  function setDisabled(disabled) {
    modeGroup.disabled = options.disabled = save.disabled = disabled;
  }
  function modeSelected() {
    return [...choices].find(([, radio]) => radio.checked)?.[0];
  }
  const render = () => { options.hidden = modeSelected() !== 'custom'; };
  modeGroup.addEventListener('change', render);
  setDisabled(true);
  options.hidden = true;
  status.textContent = 'Loading project automation settings…';
  void invoke('getAutomationSettings').then(settings => {
    choices.get(settings.mode).checked = true;
    for (const [key, control] of switches) control.checked = settings.custom[key] === true;
    render();
    if (settings.canManage) setDisabled(false);
    status.textContent = settings.canManage ? (settings.inherited ? 'Using the project’s existing workflow settings.' : '') :
      'Only Jira project administrators can change this mode.';
  }).catch(() => { status.textContent = 'Could not load the project automation mode. Reopen Automation to retry.'; });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled) return;
    const mode = modeSelected();
    if (!mode) return;
    const custom = Object.fromEntries([...switches].map(([key, control]) => [key, control.checked]));
    setDisabled(true);
    try {
      const result = await invoke('saveAutomationSettings', { mode, custom });
      const title = modes.find(([value]) => value === result.mode)?.[1];
      status.textContent = result.saved && title ? title + ' mode saved for this Jira project.' : 'Could not confirm the save.';
    } catch {
      status.textContent = 'Could not save. Check Jira project administrator access or try again.';
    } finally {
      setDisabled(false);
    }
  });
}
