/**
 * Local domain helper only: not wired to a Forge trigger, storage, or Jira.
 * The caller must supply a trustworthy authorization function and Jira adapter.
 * State and the in-flight lock live in this process only: production needs a
 * durable, atomic idempotency strategy that also covers Jira creation/retries.
 */
export function createIntakeService({ allowedProjects, authorizeForm, jira, state } = {}) {
  if (!Array.isArray(allowedProjects) || typeof authorizeForm !== 'function' ||
      typeof jira?.findPossibleMatches !== 'function' || typeof jira?.createParent !== 'function') {
    throw new TypeError('Intake requires allowedProjects, authorizeForm, and Jira adapter methods');
  }
  const projects = new Set(allowedProjects);
  const exactIds = state?.exactIds ?? new Map();
  if (!(exactIds instanceof Map)) throw new TypeError('state.exactIds must be a Map');
  const inFlight = new Map();

  async function process(event) {
    if (!event || typeof event !== 'object') return { status: 'rejected', reason: 'invalid-event' };
    if (event.selfGenerated === true) return { status: 'ignored', reason: 'self-generated' };
    if (!projects.has(event.projectKey)) return { status: 'ignored', reason: 'project-not-allowed' };
    if (!['jira-created', 'form'].includes(event.kind)) return { status: 'rejected', reason: 'unsupported-kind' };
    if (typeof event.id !== 'string' || !event.id.trim()) return { status: 'rejected', reason: 'missing-exact-id' };
    const idKey = JSON.stringify([event.projectKey, event.kind, event.id]);

    // Jira already created the parent issue (e.g. from email); never create it again.
    if (event.kind === 'jira-created') {
      if (typeof event.issueKey !== 'string' || !event.issueKey.trim()) {
        return { status: 'rejected', reason: 'missing-issue-key' };
      }
      if (exactIds.has(idKey)) return { status: 'duplicate', issueKey: exactIds.get(idKey) };
      exactIds.set(idKey, event.issueKey);
      return { status: 'adopted', issueKey: event.issueKey };
    }

    // Authorization is checked even on repeated form submissions.
    if (!(await authorizeForm(event.actor, event.projectKey))) {
      return { status: 'rejected', reason: 'unauthorized' };
    }
    if (exactIds.has(idKey)) return { status: 'duplicate', issueKey: exactIds.get(idKey) };
    if (inFlight.has(idKey)) return inFlight.get(idKey);

    const work = (async () => {
      // Candidates are not proof of identity: leave cross-channel cases for review.
      const matches = await jira.findPossibleMatches(event);
      if (!Array.isArray(matches)) throw new TypeError('findPossibleMatches must return an array');
      if (matches.length) return { status: 'review', reason: 'possible-existing-change', matches };
      const issue = await jira.createParent(event, { idempotencyKey: idKey });
      if (typeof issue?.key !== 'string' || !issue.key.trim()) {
        throw new TypeError('createParent must return a Jira issue key');
      }
      exactIds.set(idKey, issue.key);
      return { status: 'created', issueKey: issue.key };
    })();
    inFlight.set(idKey, work);
    try { return await work; } finally { inFlight.delete(idKey); }
  }

  return { process };
}
