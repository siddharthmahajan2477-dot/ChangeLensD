import {currentCrmStorage} from '../backend/isolated-storage.js';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { randomUUID } from 'node:crypto';
import { CrmRuleError, issueKeyPattern } from './core.js';
import { crmResolve } from './service.js';
import { crmStore } from './store.js';

const numeric = value => /^\d{1,20}$/.test(String(value ?? ''));
const unavailable = message => new CrmRuleError(message, 'unavailable');
const denied = () => new CrmRuleError('CRM is unavailable with your Jira access.', 'forbidden');

async function jira(path) {
  const response = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  if ([401,403,404].includes(response.status)) throw denied();
  if (!response.ok) throw unavailable('Jira could not verify access. Try again.');
  return response.json();
}

async function issue(identity, projectId) {
  const result = await jira(route`/rest/api/3/issue/${identity}?fields=project,summary,status,assignee,duedate`);
  if (String(result.fields?.project?.id) !== projectId || !numeric(result.id) || !issueKeyPattern.test(result.key ?? '')) throw denied();
  return { id: String(result.id), key: result.key, summary: result.fields.summary ?? null,
    status: result.fields.status?.name ?? null, owner: result.fields.assignee?.displayName ?? null, due: result.fields.duedate ?? null };
}

async function accessFor(context) {
  const projectId = String(context?.extension?.project?.id ?? '');
  if (!context?.accountId || !numeric(projectId)) throw denied();
  const permissions = 'BROWSE_PROJECTS,ADMINISTER_PROJECTS,EDIT_ISSUES';
  const issueId = context.extension?.issue?.id;
  if (context.extension?.issue && !numeric(issueId)) throw denied();
  const current = issueId ? await issue(issueId, projectId) : null;
  const result = current
    ? await jira(route`/rest/api/3/mypermissions?projectId=${projectId}&issueId=${current.id}&permissions=${permissions}`)
    : await jira(route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=${permissions}`);
  const right = name => result.permissions?.[name]?.havePermission === true;
  if (!right('BROWSE_PROJECTS')) throw denied();
  return { projectId, actor: context.accountId, admin: right('ADMINISTER_PROJECTS'), edit: right('EDIT_ISSUES'), issue: current };
}

async function ownerFor(accountId) {
  if (accountId == null || accountId === '') return null;
  if (typeof accountId !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(accountId)) {
    throw new CrmRuleError('Enter a valid Jira account ID for the owner.');
  }
  const user = await jira(route`/rest/api/3/user?accountId=${accountId}`);
  if (user.accountId !== accountId || user.active === false || typeof user.displayName !== 'string') {
    throw new CrmRuleError('Choose an active Jira user you can view.');
  }
  return { accountId, displayName: user.displayName.slice(0, 160) };
}

export async function jiraCrm(request, storage = currentCrmStorage()) {
  return crmResolve(request, {
    ...crmStore(storage), issue, owner: ownerFor,
    access: async context => {
      const access = await accessFor(context);
      if (storage !== kvs) {
        const key = 'cl-crm:' + access.projectId;
        if (await storage.get(key) == null) {
          const snapshot = await crmStore(kvs).load(access.projectId);
          if (!snapshot.enabled) snapshot.accounts = [];
          if (access.issue) snapshot.accounts = snapshot.accounts.filter(account =>
            account.links.some(link => link.issueId === access.issue.id));
          try { await storage.set(key,snapshot,{keyPolicy:'FAIL_IF_EXISTS'}); }
          catch (error) { if (await storage.get(key) == null) throw error; }
        }
      }
      return access;
    },
    id: randomUUID, now: () => new Date().toISOString(),
    ensureIssueEdit: async (id, projectId) => {
      const result = await jira(route`/rest/api/3/mypermissions?projectId=${projectId}&issueId=${id}&permissions=EDIT_ISSUES`);
      if (result.permissions?.EDIT_ISSUES?.havePermission !== true) throw denied();
    }
  });
}
