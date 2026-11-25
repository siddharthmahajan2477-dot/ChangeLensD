const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const issueKeyPattern = /^[A-Z][A-Z0-9_]{0,49}-[1-9][0-9]{0,14}$/;
export const emptyCrm = () => ({ enabled: false, revision: 0, accounts: [] });
export const limits = { accounts: 60, contacts: 20, activity: 30, followups: 20, links: 12, bytes: 160000 };

export class CrmRuleError extends Error {
  constructor(message, status = 'invalid') {
    super(message);
    this.status = status;
  }
}
const invalid = message => { throw new CrmRuleError(message); };
const denied = () => { throw new CrmRuleError('You do not have Jira permission for this CRM action.', 'forbidden'); };

function text(value, maximum, name, { optional = false, multiline = false } = {}) {
  if (optional && (value == null || value === '')) return '';
  const forbidden = multiline ? /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/ : /[\x00-\x1f\x7f]/;
  if (typeof value !== 'string' || forbidden.test(value) || value.length > maximum || !value.trim()) {
    invalid(`${name} requires up to ${maximum} characters.`);
  }
  return value.trim();
}
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid('Enter a valid follow-up date.');
  const timestamp = new Date(value);
  if (!Number.isFinite(timestamp.valueOf()) || timestamp.toISOString().slice(0, 10) !== value) invalid('Enter a valid follow-up date.');
  return value;
}
function find(list, id, name) {
  if (typeof id !== 'string' || !ID.test(id)) invalid(`Choose a valid ${name}.`);
  const record = list.find(item => item.id === id);
  if (!record) throw new CrmRuleError(`This ${name} is no longer available. Refresh CRM.`, 'missing');
  return record;
}
function add(list, limit, record, label) {
  if (list.length >= limit) invalid(`The limit for ${label} is ${limit}. Remove an old record before adding one.`);
  list.push(record);
}
function remove(list, id, label) {
  list.splice(list.indexOf(find(list, id, label)), 1);
}

export function summarizeAccount({ id, name, owner, followups }) {
  return { id, name, owner: owner?.displayName ?? null,
    openFollowups: followups.filter(item => !item.completedAt).length };
}

export function crmOverview(state, access) {
  const accounts = !state.enabled ? [] : state.accounts;
  return { enabled: state.enabled, revision: state.revision, canManage: access.admin,
    canEdit: state.enabled && access.edit, accounts: accounts.map(summarizeAccount),
    ...(access.issue ? { issue: { key: access.issue.key,
      accounts: accounts.filter(account => account.links.some(link => link.issueId === access.issue.id)).map(summarizeAccount) } } : {}) };
}

/** Apply one validated edit to a copy. Access and issue/owner identities are verified by the adapter. */
export function changeCrm(original, request, access, { id, now, owner, linkedIssue } = {}) {
  if (typeof request?.revision !== 'number' || request.revision !== original.revision) {
    throw new CrmRuleError('CRM changed since you opened it. Refresh before saving again.', 'conflict');
  }
  const state = structuredClone(original);
  const { action, accountId } = request;
  if (action === 'configure') {
    if (!access.admin || access.issue) denied();
    if (typeof request.enabled !== 'boolean' || (request.enabled && request.confirmAudience !== true)) {
      invalid('Confirm that people who can browse this project may see CRM records.');
    }
    state.enabled = request.enabled;
  } else {
    if (!state.enabled) throw new CrmRuleError('CRM is disabled for this project.', 'disabled');
    if (!access.edit || (access.issue && !['linkIssue','unlinkIssue'].includes(action))) denied();
    const stamp = { at: now, actor: access.actor };
    if (action === 'createAccount' || action === 'updateAccount') {
      const name = text(request.name, 100, 'Account name');
      if (state.accounts.some(account => (action === 'createAccount' || account.id !== accountId) && account.name.toLowerCase() === name.toLowerCase())) {
        invalid('An account with that name already exists.');
      }
      if (action === 'createAccount') add(state.accounts, limits.accounts, {
        id, name, owner: owner ?? null, created: stamp, contacts: [], activity: [], followups: [], links: []
      }, 'accounts');
      else Object.assign(find(state.accounts, accountId, 'account'), { name, owner: owner ?? null });
    } else {
      const account = find(state.accounts, accountId, 'account');
      switch (action) {
        case 'deleteAccount':
          if (!access.admin || request.confirm !== true) denied();
          remove(state.accounts, accountId, 'account');
          break;
        case 'addContact': {
          const name = text(request.name, 100, 'Contact name');
          const role = text(request.role, 100, 'Contact role', { optional: true });
          const email = text(request.email, 160, 'Contact email', { optional: true });
          if (email && !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) invalid('Enter a valid contact email.');
          if (email && account.contacts.some(item => item.email.toLowerCase() === email.toLowerCase())) invalid('This email is already on the account.');
          add(account.contacts, limits.contacts, { id, name, role, email }, 'account contacts');
          break;
        }
        case 'removeContact':
          remove(account.contacts, request.recordId, 'contact');
          break;
        case 'addNote':
          add(account.activity, limits.activity, { id, text: text(request.text, 800, 'Activity note', { multiline: true }), ...stamp }, 'activity notes');
          break;
        case 'removeNote':
          remove(account.activity, request.recordId, 'activity note');
          break;
        case 'addFollowup':
          add(account.followups, limits.followups, {
            id, title: text(request.title, 140, 'Follow-up title'), due: date(request.due), completedAt: null, ...stamp
          }, 'follow-ups');
          break;
        case 'toggleFollowup': {
          if (typeof request.completed !== 'boolean') invalid('Choose a follow-up status.');
          const followup = find(account.followups, request.recordId, 'follow-up');
          followup.completedAt = request.completed ? (followup.completedAt ?? now) : null;
          break;
        }
        case 'removeFollowup':
          remove(account.followups, request.recordId, 'follow-up');
          break;
        case 'linkIssue':
        case 'unlinkIssue': {
          if (!linkedIssue?.id || (access.issue && access.issue.id !== linkedIssue.id)) denied();
          const index = account.links.findIndex(link => link.issueId === linkedIssue.id);
          if (action === 'linkIssue' && index < 0) add(account.links, limits.links, { issueId: linkedIssue.id, ...stamp }, 'linked changes');
          if (action === 'unlinkIssue' && index >= 0) account.links.splice(index, 1);
          break;
        }
        default:
          invalid('Choose a supported CRM action.');
      }
    }
  }
  state.revision++;
  if (new TextEncoder().encode(JSON.stringify(state)).length > limits.bytes) {
    invalid('This project reached its CRM storage limit. Remove unused records before adding more.');
  }
  return state;
}
