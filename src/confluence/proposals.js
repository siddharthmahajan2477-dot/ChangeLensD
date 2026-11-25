import { randomUUID } from 'node:crypto';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { appendMarkup } from './append.js';
import { appendConfluenceUpdate, getConfluencePage } from './forge-adapter.js';
import { appendDiff, pageRevision, proposalAccess } from './proposal-policy.js';

const ttl = { ttl: { unit: 'DAYS', value: 14 } };
const validId = value => /^\d{1,20}$/.test(String(value ?? ''));
const validCode = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const denied = () => new Error('Proposal unavailable. Check the proposal ID, Jira issue, Confluence access and expiry.');

async function issueContext(context, loadWorkflow) {
  const issueId = context?.extension?.issue?.id;
  const user = context?.accountId;
  if (!validId(issueId) || !user) throw denied();
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}?fields=project`);
  if (!response.ok) throw denied();
  const issue = await response.json();
  const projectId = issue.fields?.project?.id;
  if (String(issue.id) !== String(issueId) || !validId(projectId)) throw denied();
  const workflow = await loadWorkflow(projectId);
  return { issueId, projectId: String(projectId), user, approvers: workflow.approvers };
}
async function requirePage(pageId) {
  const result = await getConfluencePage({ payload: { pageId } });
  if (result.status !== 'available') throw denied();
  return result.page;
}
function proposalKey(issueId, code) {
  if (!validCode(code)) throw denied();
  return `cl-confluence-proposal:${issueId}:${code}`;
}
async function loadProposal(context, payload, loadWorkflow) {
  const { issueId, projectId, user, approvers } = await issueContext(context, loadWorkflow);
  const key = proposalKey(issueId, payload?.code);
  const proposal = await kvs.getSecret(key);
  if (!proposal || proposal.projectId !== projectId || !(Date.parse(proposal.expires) > Date.now())) throw denied();
  const access = proposalAccess(proposal, user, approvers);
  if (!access.author && !access.reviewer) throw denied();
  const page = await requirePage(proposal.pageId);
  const current = pageRevision(page) === proposal.revision;
  const [review, attempt] = await Promise.all([kvs.get(`${key}:approval`), kvs.get(`${key}:publish`)]);
  const approved = review?.actor === proposal.reviewer && approvers.includes(review.actor);
  return { key, user, proposal, access, page, current, approved, attempt };
}

export async function saveConfluenceProposal({ context, payload }, loadWorkflow) {
  const { issueId, projectId, user, approvers } = await issueContext(context, loadWorkflow);
  const { pageId, version, reviewer, text } = payload ?? {};
  if (!approvers.includes(reviewer) || reviewer === user) throw new Error('Select a configured approver other than yourself.');
  appendMarkup(text);
  const page = await requirePage(pageId);
  const revision = pageRevision(page);
  if (!revision || page.version !== version) throw new Error('Reload the published page before saving the proposal.');
  const code = randomUUID();
  const expires = new Date(Date.now() + 14 * 86400000).toISOString();
  await kvs.setSecret(proposalKey(issueId, code), { projectId, author: user, reviewer, pageId, version, revision, text: text.trim(), expires },
    { ...ttl, keyPolicy: 'FAIL_IF_EXISTS' });
  return { code, expires };
}

export async function getConfluenceProposal({ context, payload }, loadWorkflow) {
  const { proposal, access, page, current, approved, attempt } = await loadProposal(context, payload, loadWorkflow);
  return {
    title: page.title, version: proposal.version, diff: appendDiff(proposal.text), current,
    state: attempt?.status ?? (approved ? 'approved' : 'awaiting-review'),
    canApprove: access.reviewer && current && !approved && !attempt,
    canPublish: current && approved && !attempt
  };
}

export async function approveConfluenceProposal({ context, payload }, loadWorkflow) {
  const { key, user, access, current, approved, attempt } = await loadProposal(context, payload, loadWorkflow);
  if (!access.reviewer) throw new Error('Only the assigned reviewer can approve this proposal.');
  if (!current || attempt) throw new Error('The proposal is stale or has a publication attempt.');
  if (!approved) await kvs.set(`${key}:approval`, { actor: user, at: new Date().toISOString() }, { ...ttl, keyPolicy: 'FAIL_IF_EXISTS' });
  return { status: 'approved' };
}

export async function publishConfluenceProposal({ context, payload }, loadWorkflow) {
  const { key, proposal, current, approved, attempt } = await loadProposal(context, payload, loadWorkflow);
  if (!current || !approved || attempt || payload?.confirmed !== true) throw new Error('A current, approved proposal and explicit confirmation are required.');
  await kvs.set(`${key}:publish`, { status: 'unconfirmed' }, { ...ttl, keyPolicy: 'FAIL_IF_EXISTS' });
  const result = await appendConfluenceUpdate({ payload: {
    pageId: proposal.pageId, version: proposal.version, text: proposal.text, confirmed: true
  } });
  await kvs.set(`${key}:publish`, { status: result.status }, ttl);
  return result;
}
