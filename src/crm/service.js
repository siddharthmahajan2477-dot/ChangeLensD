import { changeCrm, crmOverview, CrmRuleError, issueKeyPattern } from './core.js';

const denied = () => new CrmRuleError('CRM is unavailable with your Jira access.', 'forbidden');

export async function crmResolve(request, adapters) {
  try {
    const access = await adapters.access(request.context);
    const state = await adapters.load(access.projectId);
    const payload = request.payload ?? {};
    if (payload.action === 'overview') return { status: 'ok', ...crmOverview(state, access) };
    if (payload.action === 'account') {
      if (!state.enabled) throw new CrmRuleError('CRM is disabled for this project.', 'disabled');
      const account = state.accounts.find(item => item.id === payload.accountId);
      if (!account || (access.issue && !account.links.some(link => link.issueId === access.issue.id))) {
        throw new CrmRuleError('This account is unavailable for the current view.', 'missing');
      }
      const result = await Promise.allSettled(account.links.map(link => adapters.issue(link.issueId, access.projectId)));
      const visible = result.flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
      const { links, ...detail } = account;
      return { status: 'ok', revision: state.revision, account: detail, issues: visible, incomplete: visible.length !== result.length };
    }
    if (payload.revision !== state.revision) throw new CrmRuleError('CRM changed since you opened it. Refresh before saving again.', 'conflict');
    if (payload.action !== 'configure' && !state.enabled) throw new CrmRuleError('CRM is disabled for this project.', 'disabled');
    if (payload.action !== 'configure' && !access.edit) throw denied();
    let linkedIssue;
    let owner;
    if (['linkIssue','unlinkIssue'].includes(payload.action)) {
      if (access.issue) linkedIssue = access.issue;
      else {
        const key = typeof payload.issueKey === 'string' && payload.issueKey.trim().toUpperCase();
        if (!issueKeyPattern.test(key || '')) throw new CrmRuleError('Enter a visible Jira issue key in this project.');
        linkedIssue = await adapters.issue(key, access.projectId);
        await adapters.ensureIssueEdit(linkedIssue.id, access.projectId);
      }
    }
    if (!access.issue && ['createAccount','updateAccount'].includes(payload.action)) owner = await adapters.owner(payload.owner);
    const next = changeCrm(state, payload, access, { id: adapters.id(), now: adapters.now(), owner, linkedIssue });
    await adapters.save(access.projectId, state.revision, next);
    return { status: 'saved', ...crmOverview(next, access) };
  } catch (error) {
    if (error instanceof CrmRuleError) return { status: error.status, message: error.message };
    return { status: 'unavailable', message: 'CRM could not load or save. Refresh and check your Jira access.' };
  }
}

