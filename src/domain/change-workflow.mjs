/**
 * Pure change-management rules. No Jira, email, CI, clock or network access.
 * Adapters are responsible for permissions, durable writes and authenticating
 * evidence before setting a system verification record.
 */

const CHECK_STATES = new Set(['pass', 'fail', 'pending', 'unknown']);

function isPresent(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Evidence is team-reported unless an adapter has supplied a verification
 * record from an explicitly trusted source. The allowlist must come from
 * trusted server-side code, not the submitted report. This pure function does
 * not independently authenticate a test run or authorize the caller.
 */
export function evidenceProvenance(evidence, { trustedSources = [] } = {}) {
  if (!evidence || !isPresent(evidence.reference)) return 'missing';
  if (!Array.isArray(trustedSources)) throw new TypeError('trustedSources must be an array');
  const verification = evidence.verification;
  if (
    verification &&
    isPresent(verification.source) &&
    isPresent(verification.verifiedAt) &&
    trustedSources.includes(verification.source)
  ) {
    parseTimestamp(verification.verifiedAt);
    return 'system-verified';
  }
  return 'team-reported';
}

/**
 * An unlinked evidence item is unaffected by decision revisions. Linked items
 * without a revision, or referring to a future revision, need human review.
 */
export function evidenceCurrency(evidence, { decisionSensitive = false, decisionRevision, codeRevisionSensitive = false, codeRevision, environment } = {}) {
  if (!evidence || !isPresent(evidence.reference)) return 'missing';
  if (decisionSensitive) {
    if (!Number.isInteger(decisionRevision) || decisionRevision < 0) return 'unknown';
    if (!Number.isInteger(evidence.decisionRevision) || evidence.decisionRevision < 0) return 'unknown';
    if (evidence.decisionRevision > decisionRevision) return 'unknown';
    if (evidence.decisionRevision < decisionRevision) return 'stale';
  }
  if (codeRevisionSensitive) {
    if (!isPresent(codeRevision) || !isPresent(evidence.codeRevision)) return 'unknown';
    if (codeRevision !== evidence.codeRevision) return 'stale';
  }
  if (isPresent(environment)) {
    if (!isPresent(evidence.environment)) return 'unknown';
    if (environment.toLowerCase() !== evidence.environment.toLowerCase()) return 'stale';
  }
  return 'current';
}

/**
 * Required checks must pass unless they have an explicitly documented waiver.
 * A waiver needs a reason, approver and valid timestamp. Its presence here is
 * not proof that the approver is authorized: the adapter must enforce that.
 * An absent check/evidence or malformed waiver is unknown; a pending/failed
 * check or stale evidence blocks release. Optional checks do not block.
 *
 * This calculates readiness only. It is not a release approval or deployment.
 */
export function evaluateReadiness(checks, { decisionRevision, codeRevision, environment } = {}) {
  if (!Array.isArray(checks)) throw new TypeError('checks must be an array');
  const requiredChecks = checks.filter((check) => check.required === true);
  if (requiredChecks.length === 0) {
    return { status: 'unknown', reasons: [{ code: 'no-required-checks' }] };
  }

  const blocked = [];
  const unknown = [];
  for (const check of requiredChecks) {
    if (!isPresent(check.id)) throw new TypeError('every required check must have an id');
    if (check.applicable === false) {
      const waiver = check.waiver;
      let valid = !!waiver && isPresent(waiver.reason) && isPresent(waiver.approvedBy) && isPresent(waiver.approvedAt);
      if (valid) {
        try { parseTimestamp(waiver.approvedAt); } catch { valid = false; }
      }
      if (!valid) unknown.push({ checkId: check.id, code: 'waiver-missing-or-invalid' });
      continue;
    }
    const status = check.status ?? 'unknown';
    if (!CHECK_STATES.has(status)) throw new TypeError(`invalid check status: ${status}`);
    if (status === 'fail' || status === 'pending') {
      blocked.push({ checkId: check.id, code: status === 'fail' ? 'check-failed' : 'check-pending' });
      continue;
    }
    if (status === 'unknown') {
      unknown.push({ checkId: check.id, code: 'check-unknown' });
      continue;
    }
    if (check.evidenceRequired === true) {
      const currency = evidenceCurrency(check.evidence, {
        decisionSensitive: check.decisionSensitive === true,
        decisionRevision,
        codeRevisionSensitive: check.codeRevisionSensitive === true,
        codeRevision,
        environment,
      });
      if (currency === 'stale') blocked.push({ checkId: check.id, code: 'evidence-stale' });
      if (currency === 'missing') unknown.push({ checkId: check.id, code: 'evidence-missing' });
      if (currency === 'unknown') unknown.push({ checkId: check.id, code: 'evidence-currency-unknown' });
    }
  }
  return {
    status: blocked.length ? 'blocked' : unknown.length ? 'unknown' : 'ready',
    reasons: [...blocked, ...unknown],
  };
}

/** Advance only after a real decision change; evidence itself is not rewritten. */
export function changeDecision(decision, newText, changedAt) {
  if (!decision || !Number.isInteger(decision.revision) || decision.revision < 0) {
    throw new TypeError('decision must have a non-negative revision');
  }
  if (!isPresent(newText)) throw new TypeError('decision text is required');
  parseTimestamp(changedAt);
  if (decision.text === newText) return { ...decision };
  return { ...decision, text: newText, revision: decision.revision + 1, changedAt };
}

/** Reject timezone-free timestamps to avoid silently assuming a user's timezone. */
export function parseTimestamp(value) {
  const parts = isPresent(value) && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!parts) {
    throw new TypeError('timestamp must be an ISO timestamp with timezone');
  }
  const [, year, month, day, hour, minute, second] = parts.map(Number);
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 ||
      calendar.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) {
    throw new TypeError('invalid timestamp');
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new TypeError('invalid timestamp');
  return parsed;
}

/** Null means a timestamp is missing, not that elapsed time was zero. */
export function elapsedMilliseconds(start, end) {
  if (start == null || end == null) return null;
  const result = parseTimestamp(end) - parseTimestamp(start);
  if (result < 0) throw new RangeError('end precedes start');
  return result;
}

export function evaluateDeadline(deadline, now, { reminderWindowMs = 0 } = {}) {
  if (deadline == null) return { status: 'unknown', remainingMs: null };
  if (!Number.isFinite(reminderWindowMs) || reminderWindowMs < 0) {
    throw new RangeError('reminder window must be non-negative');
  }
  const remainingMs = parseTimestamp(deadline) - parseTimestamp(now);
  return {
    status: remainingMs < 0 ? 'overdue' : remainingMs <= reminderWindowMs ? 'due-soon' : 'on-track',
    remainingMs,
  };
}

function normalized(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

/**
 * Exact source identities may be reused idempotently. Matching a service and
 * title is only a review hint, never proof that two reports are duplicates.
 * Storage adapters must still enforce atomic uniqueness to avoid races.
 */
export function assessIntake(incoming, existingChanges) {
  if (!incoming || !Array.isArray(existingChanges)) throw new TypeError('report and existing changes are required');
  const hasSource = isPresent(incoming.source) && isPresent(incoming.sourceId);
  if (hasSource) {
    const exact = existingChanges.filter((change) =>
      (change.sourceEvents ?? []).some((event) =>
        event.source === incoming.source && event.sourceId === incoming.sourceId));
    if (exact.length === 1) return { action: 'reuse', changeId: exact[0].id, reason: 'same-source-event' };
    if (exact.length > 1) return { action: 'review', candidates: exact.map((item) => item.id), reason: 'conflicting-source-event' };
  }
  if (!isPresent(incoming.service) || !isPresent(incoming.title)) {
    return { action: 'review', candidates: [], reason: 'missing-service-or-title' };
  }
  const candidates = existingChanges.filter((change) =>
    normalized(change.service) === normalized(incoming.service) &&
    normalized(change.title) === normalized(incoming.title));
  if (candidates.length) return { action: 'review', candidates: candidates.map((item) => item.id), reason: 'possible-duplicate' };
  return { action: 'create', reason: 'no-match' };
}
