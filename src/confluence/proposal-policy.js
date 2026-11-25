import { createHash } from 'node:crypto';

export function pageRevision(page) {
  if (page?.status !== 'current' || page.truncated || typeof page.content !== 'string' ||
      !Number.isSafeInteger(page.version) || page.version < 1) return null;
  return createHash('sha256').update(JSON.stringify([page.id, page.title, page.version, page.content])).digest('hex');
}

export function appendDiff(text) {
  return ['@@ Append at end of page @@', ...text.split(/\r\n|\r|\n/).map(line => '+' + line)].join('\n');
}

export function proposalAccess(proposal, user, approvers) {
  const reviewer = Boolean(user && proposal.reviewer === user && proposal.author !== user && approvers.includes(user));
  return { author: Boolean(user && proposal.author === user), reviewer };
}
