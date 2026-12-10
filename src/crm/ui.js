function node(document, tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

export function mountCrm({ document, invoke, surface, openIssue, openProject, onEnabled }) {
  const panel = node(document, 'section', null, 'workspace-preview workspace-crm');
  panel.id = 'workspace-crm';
  panel.hidden = true;
  const heading = node(document, 'h2', 'CRM');
  heading.tabIndex = -1;
  const status = node(document, 'p', null, 'workspace-load-status');
  status.setAttribute('role', 'status');
  const output = node(document, 'div', null, 'crm-content');
  panel.append(heading, status, output);
  let busy = false;
  let data = null;
  let active = null;
  let detail = null;

  function button(label, click, trustedOnly = false) {
    const element = node(document, 'button', label, 'workspace-secondary');
    element.type = 'button';
    element.addEventListener('click', event => {
      if (!trustedOnly || event.isTrusted === true) return click(event.currentTarget);
    });
    return element;
  }
  function say(text, error = false) {
    status.textContent = text;
    if (error) status.dataset.tone = 'danger';
    else status.removeAttribute('data-tone');
  }
  function form(label, fields, submit) {
    const wrapper = node(document, 'form');
    wrapper.className = 'crm-form';
    for (const field of fields) {
      const [name, caption, type, value, limit] = field;
      if (type === 'owner') {
        wrapper.append(ownerPicker(value));
        continue;
      }
      const fieldLabel = node(document, 'label', caption);
      const control = node(document, type === 'textarea' || type === 'select' ? type : 'input');
      control.name = name;
      if (type === 'select') {
        for (const item of value) {
          const option = node(document, 'option', item.name);
          option.value = item.id;
          control.append(option);
        }
      } else if (type === 'checkbox') {
        control.type = 'checkbox';
        control.checked = Boolean(value);
      } else {
        if (type !== 'textarea') control.type = type;
        control.value = value ?? '';
        if (limit) control.maxLength = limit;
      }
      control.required = !caption.endsWith('(optional)') && type !== 'checkbox';
      fieldLabel.append(control);
      wrapper.append(fieldLabel);
    }
    const action = button(label, () => {});
    action.type = 'submit';
    wrapper.addEventListener('submit', event => {
      event.preventDefault();
      if (busy || !wrapper.reportValidity()) return;
      submit(Object.fromEntries(new FormData(wrapper)), action);
    });
    wrapper.append(action);
    return wrapper;
  }
  function ownerPicker(owner) {
    const wrap = node(document, 'div');
    const searchLabel = node(document, 'label', 'Find owner by name');
    const search = node(document, 'input');
    search.type = 'search';
    search.maxLength = 100;
    searchLabel.append(search);
    const chosenLabel = node(document, 'label', 'Owner (optional)');
    const chosen = node(document, 'select');
    chosen.name = 'owner';
    chosenLabel.append(chosen);
    function options(users, selected) {
      const empty = node(document, 'option', 'Unassigned');
      empty.value = '';
      chosen.replaceChildren(empty);
      for (const user of users) {
        const option = node(document, 'option', user.displayName);
        option.value = user.accountId;
        chosen.append(option);
      }
      chosen.value = selected;
    }
    options(owner ? [owner] : [], owner?.accountId ?? '');
    const find = button('Search Jira owners', trigger => task(trigger, 'Searching Jira owners…', async () => {
      const query = search.value.trim();
      if (query.length < 2) { say('Enter at least two characters to find a Jira owner.'); return; }
      const users = await invoke('searchAssignees', { query });
      const selected = [...chosen.options].find(option => option.value && option.value === chosen.value);
      const results = new Map(users.map(user => [user.accountId, user]));
      if (selected && !results.has(selected.value)) {
        results.set(selected.value, { accountId: selected.value, displayName: selected.textContent });
      }
      options(results.values(), selected?.value ?? '');
      say(users.length ? 'Select an owner from the results.' : 'No assignable Jira users matched.');
      if (users.length) chosen.focus();
    }));
    search.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      find.click();
    });
    wrap.append(searchLabel, find, chosenLabel);
    return wrap;
  }
  function disclosure(title, ...children) {
    const details = node(document, 'details', null, 'crm-disclosure');
    details.append(node(document, 'summary', title), ...children);
    return details;
  }
  function list(items, empty, paint) {
    if (!items.length) return node(document, 'p', empty, 'workspace-empty');
    const list = node(document, 'ul', null, 'crm-list');
    for (const item of items) {
      const row = node(document, 'li');
      paint(row, item);
      list.append(row);
    }
    return list;
  }
  async function send(payload) {
    const result = await invoke('jiraCrm', payload);
    if (!['ok', 'saved'].includes(result.status)) {
      const error = new Error(result.message || 'CRM is unavailable.');
      error.status = result.status;
      throw error;
    }
    return result;
  }
  async function task(trigger, description, operation) {
    if (busy) return;
    busy = true;
    if (trigger) trigger.disabled = true;
    panel.setAttribute('aria-busy', 'true');
    say(description);
    try { await operation(); }
    catch (error) {
      if (['forbidden', 'disabled'].includes(error.status)) { data = null; detail = null; active = null; render(); }
      say(error.message || 'CRM is unavailable. Refresh and try again.', true);
    }
    finally {
      busy = false;
      if (trigger) trigger.disabled = false;
      panel.removeAttribute('aria-busy');
    }
  }
  async function refresh(trigger) {
    await task(trigger, 'Loading CRM…', async () => {
      data = await send({ action: 'overview' });
      if (!data.enabled || !(data.issue?.accounts ?? data.accounts).some(account => account.id === active)) active = null;
      await loadDetail();
      render();
      say(data.enabled ? '' : 'CRM is off for this project.');
    });
  }
  async function loadDetail() {
    detail = active ? await send({ action: 'account', accountId: active }) : null;
  }
  async function selectAccount(accountId, trigger) {
    await task(trigger, 'Loading account…', async () => {
      const next = await send({ action: 'account', accountId });
      active = accountId;
      detail = next;
      render();
      const title = output.querySelector('.crm-account-heading');
      title?.focus();
      say('');
    });
  }
  function commit(action, values, trigger) {
    return task(trigger, 'Saving CRM changes…', async () => {
      data = await send({ action, ...values, revision: detail?.revision ?? data.revision });
      if (action === 'createAccount') {
        active = data.accounts.find(item => item.name.toLowerCase() === values.name.trim().toLowerCase())?.id ?? null;
      }
      if (!data.enabled || !(data.issue?.accounts ?? data.accounts).some(account => account.id === active)) active = null;
      try {
        await loadDetail();
        render();
        say('CRM changes saved.');
        heading.focus();
      } catch (error) {
        detail = null;
        render();
        say('Changes saved. The account could not refresh. Use Refresh CRM to reload it.', true);
      }
    });
  }
  function accountFields(account) {
    return [
      ['name','Account name','text',account?.name,100],
      ['owner','Owner (optional)','owner',account?.owner]
    ];
  }
  function settings() {
    if (data.enabled) {
      return disclosure('CRM settings', node(document, 'p', 'Disabling CRM hides its records and preserves them for reactivation.'),
        button('Disable CRM', trigger => commit('configure', {enabled:false}, trigger)));
    }
    return form('Enable CRM', [['confirmAudience','I confirm that people who can browse this project may read CRM records.','checkbox']], (fields, trigger) =>
      commit('configure', { enabled: true, confirmAudience: Boolean(fields.confirmAudience) }, trigger));
  }
  function accountView(data) {
    const { account, issues, incomplete } = detail;
    const detailView = node(document, 'article', null, 'crm-detail');
    const title = node(document, 'h3', account.name, 'crm-account-heading');
    title.tabIndex = -1;
    detailView.append(title, node(document, 'p', `Owner · ${account.owner?.displayName ?? 'Unassigned'}`, 'workspace-preview-location'));
    const edit = surface === 'project' && data.canEdit;
    if (edit) detailView.append(disclosure('Edit account', form('Save account', accountFields(account), (fields, trigger) =>
      commit('updateAccount', { ...fields, accountId: account.id }, trigger))));
    const sections = [
      ['Contacts', account.contacts, 'No contacts added.', (row,item) => {
        row.append(node(document,'strong',item.name), node(document,'p',[item.role,item.email].filter(Boolean).join(' · ')));
      }, 'removeContact', form('Add contact', [
        ['name','Contact name','text','',100], ['role','Role (optional)','text','',100], ['email','Email (optional)','email','',160]
      ], (fields, trigger) => commit('addContact', { ...fields, accountId: account.id }, trigger))],
      ['Activity', [...account.activity].reverse(), 'No activity notes added.', (row,item) => {
        row.append(node(document,'p',item.text), node(document,'small',new Date(item.at).toLocaleString()));
      }, 'removeNote', form('Add activity note', [['text','Activity note','textarea','',800]], (fields, trigger) =>
        commit('addNote', { ...fields, accountId: account.id }, trigger))],
      ['Follow-ups', [...account.followups].sort((a,b) => a.due.localeCompare(b.due)), 'No follow-ups added.', (row,item) => {
        row.append(node(document,'strong',item.title), node(document,'p',`${item.due} · ${item.completedAt ? 'Complete' : 'Open'}`));
        if (edit) row.append(button(item.completedAt ? 'Reopen follow-up' : 'Complete follow-up', trigger =>
          commit('toggleFollowup', {accountId:account.id, recordId:item.id, completed:!item.completedAt}, trigger)));
      }, 'removeFollowup', form('Add follow-up', [['title','Follow-up title','text','',140],['due','Due date','date']], (fields, trigger) =>
        commit('addFollowup', { ...fields, accountId: account.id }, trigger))]
    ];
    for (const [name, rows, empty, paint, removeAction, create] of sections) {
      const entries = list(rows, empty, (row,item) => {
        paint(row,item);
        if (edit) row.append(disclosure('Remove', button('Confirm removal', trigger =>
          commit(removeAction, {accountId:account.id, recordId:item.id}, trigger), true)));
      });
      detailView.append(disclosure(name, entries, ...(edit ? [create] : [])));
    }
    const links = list(issues, 'No linked changes are visible.', (row,issue) => {
      row.append(
        button(issue.key, trigger => task(trigger, 'Opening Jira issue…', async () => { await openIssue(issue.key); say(''); })),
        node(document,'p',issue.summary || 'Summary unavailable'),
        node(document,'small',`Jira status · ${issue.status ?? 'Unavailable'} · Owner ${issue.owner ?? 'Unavailable'}`)
      );
      if (edit) row.append(button('Unlink from account', trigger =>
        commit('unlinkIssue', {accountId:account.id, issueKey:issue.key}, trigger)));
    });
    const linked = disclosure('Linked Jira changes', links);
    if (incomplete) linked.append(node(document,'p','Some linked issues are unavailable with your Jira access.'));
    if (edit) linked.append(form('Link Jira change', [['issueKey','Jira issue key','text','',66]], (fields, trigger) =>
      commit('linkIssue', {...fields, accountId:account.id},trigger)));
    detailView.append(linked);
    if (edit && data.canManage) detailView.append(disclosure('Delete account', node(document,'p','Deleting this account removes its CRM contacts, notes, follow-ups, and links.'),
      button('Confirm account deletion', trigger => commit('deleteAccount',{ accountId:account.id, confirm:true },trigger), true)));
    return detailView;
  }
  function renderIssue() {
    const linked = data.issue.accounts;
    output.append(node(document,'h3',`Customer impact · ${data.issue.key}`),
      list(linked,'No customer accounts are linked to this issue.',(row,account) => {
        const link = button(account.name, trigger => selectAccount(account.id, trigger));
        link.setAttribute('aria-pressed',String(account.id === active));
        row.append(link,node(document,'small',`Owner · ${account.owner ?? 'Unassigned'}`));
        if (data.canEdit) row.append(button('Unlink account', trigger => commit('unlinkIssue',{accountId:account.id},trigger)));
      }));
    const candidates = data.accounts.filter(account => !linked.some(item => item.id === account.id));
    if (data.canEdit && candidates.length) {
      output.append(form('Link account to this change',[['accountId','Account','select',candidates]],
        (fields,trigger) => commit('linkIssue',fields,trigger)));
    }
    if (openProject) output.append(button('Open project CRM', trigger => task(trigger,'Opening project CRM…',async () => {
      await openProject('CRM');
      say('');
    })));
  }
  function render() {
    onEnabled?.(data?.enabled === true);
    output.replaceChildren();
    if (!data) return;
    if (surface === 'project' && data.canManage) output.append(settings());
    if (!data.enabled) {
      if (surface === 'issue' || !data.canManage) output.append(node(document,'p','Ask a Jira project administrator to enable CRM.'));
      return;
    }
    if (surface === 'issue') renderIssue();
    else {
      output.append(node(document,'h3','Customer accounts'), list(data.accounts,'No customer accounts yet.',(row,account) => {
        const link = button(account.name, trigger => selectAccount(account.id,trigger));
        link.setAttribute('aria-pressed',String(account.id === active));
        row.append(link,node(document,'small',`${account.owner ?? 'Unassigned'} · ${account.openFollowups} open follow-ups`));
      }));
      if (data.canEdit) output.append(disclosure('New account',
        form('Create account',accountFields(),(fields,trigger) => commit('createAccount',fields,trigger))));
    }
    if (detail) output.append(accountView(data));
  }
  panel.insertBefore(button('Refresh CRM', refresh), output);
  async function open() {
    panel.hidden = false;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'nearest' });
    if (!data) await refresh();
  }
  return { panel, open };
}
