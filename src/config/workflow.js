import { automationEnabled } from './automation-mode.js';

const account = /^[A-Za-z0-9:_-]{1,128}$/;
const jiraId = /^\d{1,20}$/;
export const serviceKey = value => value.trim().toLowerCase();

export function validateWorkflow(input) {
  if (!Array.isArray(input?.rules) || input.rules.length > 10 ||
      !Array.isArray(input.approvers) || input.approvers.length > 20 ||
      !input.approvers.every(value => typeof value === 'string' && account.test(value))) {
    throw new Error('Use at most 10 service rules and 20 Jira approver account IDs.');
  }
  const services = new Set();
  const rules = input.rules.map(rule => {
    const service = typeof rule?.service === 'string' ? rule.service.trim() : '';
    const owner = rule?.owner ?? '';
    const subtaskType = rule?.subtaskType ?? '';
    const tasks = rule?.tasks;
    if (!service || service.length > 200 || services.has(serviceKey(service)) ||
        typeof owner !== 'string' || (owner && !account.test(owner)) ||
        typeof subtaskType !== 'string' || (subtaskType && !jiraId.test(subtaskType)) ||
        !Array.isArray(tasks) || tasks.length > 3 ||
        !tasks.every(task => typeof task === 'string' && task.trim() && task.trim().length <= 255) ||
        (tasks.length > 0 && !subtaskType)) {
      throw new Error('Use unique service names, a Jira account ID for the owner, and up to three named subtasks with a Jira subtask type.');
    }
    services.add(serviceKey(service));
    const summaries = tasks.map(task => task.trim());
    if (new Set(summaries.map(serviceKey)).size !== summaries.length) throw new Error('Use distinct subtask names.');
    return { service, owner, subtaskType, tasks: summaries };
  });
  return { rules, approvers: [...new Set(input.approvers)] };
}

export function applyWorkflow(change, workflow, automation) {
  const rule = workflow.rules.find(entry => serviceKey(entry.service) === serviceKey(change.service));
  const assign = !automation || automationEnabled(automation, 'assignOwners');
  const createTasks = !automation || automationEnabled(automation, 'createSubtasks');
  return { change: { ...change, assignee: change.assignee || (assign ? rule?.owner : '') || '' },
    rule: createTasks ? rule : undefined };
}

export function mayRecordDecision(decision, accountId, workflow) {
  if (!accountId) return false;
  if (!workflow.approvers.length) return decision !== 'proceed';
  return workflow.approvers.includes(accountId);
}

export async function runConfiguredTasks(rule, createTask) {
  const results = [];
  for (const summary of rule?.tasks ?? []) {
    try {
      const key = await createTask(summary);
      results.push({ summary, status: key ? 'created' : 'unconfirmed', ...(key ? { key } : {}) });
    } catch {
      results.push({ summary, status: 'unconfirmed' });
    }
  }
  return results;
}
