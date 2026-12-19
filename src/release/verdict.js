export const proofStatus = Object.freeze({ verified: 'Verified', blocked: 'Blocked', unavailable: 'Unavailable' });

const blocker = (code, message, checkId = null) => ({ code, checkId, message });

export function evidenceDeadline(timestamp, maxAgeHours) {
  return timestamp + maxAgeHours * 3600000;
}

export function computeVerdict(binding, policy) {
  const now = policy.now ?? Date.now();
  const rows = binding.criteria ?? [];
  let aged = false;
  const current = rows.filter(row => {
    const at = Date.parse(row.proofAt ?? row.proof?.at);
    if (!(policy.maxAgeHours > 0) || !Number.isFinite(at) || at > now) return false;
    if (now >= evidenceDeadline(at, policy.maxAgeHours)) {
      if (row.verdict === proofStatus.verified || row.verdict === 'Regression reproduced') aged = true;
      return false;
    }
    return true;
  });
  const regression = current.find(row => row.verdict === 'Regression reproduced');
  const verified = current.find(row => row.verdict === proofStatus.verified);
  const proof = regression ? 'BLOCKED' : verified ? 'VERIFIED' : 'UNAVAILABLE';
  const criterionName = (regression ?? verified ?? rows[0])?.name;
  const blockers = [...(binding.blockers ?? [])];
  if (regression) blockers.push(blocker('REGRESSION', regression.reason, regression.checkId));
  if (proof === 'UNAVAILABLE' && aged) blockers.push(blocker('EVIDENCE_AGED', 'Stored proof is outside the current evidence window.'));
  const releaseStates = binding.releaseStates;
  const readiness = releaseStates?.includes('blocked') ? 'blocked' :
    !releaseStates?.length || releaseStates.includes('unknown') ? 'unknown' : 'ready';
  return {
    state: proof,
    criterionName,
    readiness,
    blockers,
    reason: blockers[0]?.code ?? (proof === 'UNAVAILABLE' ? 'EVIDENCE_UNAVAILABLE' : null)
  };
}

export function assertDerivable(state, binding, policy, { development = false } = {}) {
  const result = computeVerdict(binding, policy);
  if (state === result.state) return result;
  if (development) throw new Error('Incident proof state does not match the supplied evidence.');
  return {
    ...result, state: 'UNAVAILABLE', reason: 'EVIDENCE_UNDERIVED',
    blockers: [...result.blockers, blocker('EVIDENCE_UNDERIVED', 'Incident proof state could not be derived.')]
  };
}

// The legacy fields remain authoritative and readable for reports imported before version 1.
export function evidenceBinding(receipt) {
  const { binding, steps, suite } = receipt;
  return receipt.evidenceBinding ?? {
    issueKey: receipt.issueKey ?? null, candidateSha: steps?.[2]?.commits?.[0] ?? null,
    checklistSnapshotId: binding?.snapshotId ?? null, criterionId: binding?.checkId ?? null,
    suiteDigest: suite ?? null, runId: binding?.runId ?? null,
    importedAt: null, bindingVersion: 0, invalidatedBy: null
  };
}

const suitePattern = /^cl-suite:([a-f0-9]{64})$/;

export function criterionReceipt(check, checklist, release, history, { includeProof = false } = {}) {
  const suite = suitePattern.exec(check.reference)?.[1];
  const missing = (reason, recovery) => ({ verdict: 'Result not received', reason, ...(includeProof && recovery ? { recovery } : {}) });
  if (!suite) return { verdict: 'No test linked', reason: 'In the checklist evidence reference, enter cl-suite: followed by the 64-character lowercase SHA-256 digest of the reviewed test driver. Save the checklist for this candidate.' };
  if (checklist.edited) return missing('Save a new checklist snapshot after editing a Jira comment.');
  const target = release?.target;
  if (!target || !release.repoUuid) return missing('Select a release target to match this criterion to a pipeline run.', 'target');
  if (checklist.target?.revision !== target.commit || checklist.target?.environment !== release.environment)
    return missing('Save the checklist for the current release commit and environment.');
  if (!release.signer) return missing('Configure the project build signing public key.', 'signer');
  let signedWithPreviousKey = false;
  let row;
  for (const receipt of history.rows) {
    const binding = evidenceBinding(receipt);
    if (binding.invalidatedBy || binding.checklistSnapshotId !== checklist.commentId ||
        binding.criterionId !== check.id || binding.runId !== target.runId ||
        binding.suiteDigest !== suite || binding.candidateSha !== target.commit) continue;
    if (receipt.protocol !== 'incident-assertion-v1' || receipt.binding?.snapshotId !== checklist.commentId ||
        receipt.binding?.checkId !== check.id || receipt.binding.runId !== target.runId ||
        receipt.repoUuid !== release.repoUuid || receipt.suite !== suite ||
        receipt.steps?.[2]?.commits?.[0] !== target.commit) continue;

    if (receipt.signer !== release.signer) {
      signedWithPreviousKey = true;
      continue;
    }
    if (history.partial || (row && receipt.result !== row.result)) {
      return { verdict: 'Inconclusive', reason: 'The available records are incomplete or disagree. Review the original runs.' };
    }
    row ??= receipt;
  }
  if (!row) {
    if (signedWithPreviousKey) return missing('Import the signed run again so ChangeLens can verify it against the current build signing key.', 'import');
    return missing(history.partial ? 'No matching receipt in the available history.' : 'Import a signed incident run for this checklist and release target.', 'import');
  }
  const labels = {
    'Candidate passed regression check': [proofStatus.verified, 'The reviewed assertion reproduced the original failure and passed on the fix and candidate.'],
    'Regression reproduced on candidate': ['Regression reproduced', 'The original failure occurred on the candidate. Review the failing assertion.']
  };
  const [verdict, reason] = labels[row.result] ?? ['Inconclusive', 'The controls or execution did not establish a reliable result.'];
  const proof = includeProof ? { steps: row.steps, binding: row.binding, suite: row.suite, ...(row.at ? { at:row.at } : {}) } : undefined;
  return { verdict, reason, source:row.source, commit:target.commit, ...(proof ? { proof } : {}) };
}

export function resolveApprovalEligibility({ actor, targetAuthor, ownership, approvers }) {
  if (actor && ownership?.acknowledged?.includes(actor)) {
    return { eligible: false, role: 'OWNER_ACKNOWLEDGED', reasonCode: 'OWNER_ACKNOWLEDGED',
      reason: 'You acknowledged ownership of this change.' };
  }
  if (actor && actor === targetAuthor) {
    return { eligible: false, role: 'TARGET_SAVER', reasonCode: 'TARGET_SAVER',
      reason: 'You saved the release target for this candidate.' };
  }
  if (ownership?.available === false) {
    return { eligible: false, role: null, reasonCode: 'OWNERSHIP_UNAVAILABLE',
      reason: 'Could not verify ownership acknowledgement history. Refresh the review before approving.' };
  }
  if (actor && !ownership?.acknowledged?.length && ownership?.assignee === actor) {
    return { eligible: false, role: 'ASSIGNEE_FALLBACK', reasonCode: 'ASSIGNEE_FALLBACK',
      reason: 'You are recorded as the owner of this change.' };
  }
  if (!actor || (approvers && !approvers.includes(actor))) {
    return { eligible: false, role: null, reasonCode: 'APPROVER_REQUIRED',
      reason: 'Only a configured release approver can approve.' };
  }
  return { eligible: true, role: 'ELIGIBLE_APPROVER', reasonCode: null, reason: null };
}

export function approvalDenial(review) {
  return resolveApprovalEligibility(review).reason;
}

export function canApproveRelease(review) {
  return review.state === 'ready' && !review.priorApproval && resolveApprovalEligibility(review).eligible;
}


export function currentRecordedApproval({ storedApproval, digest, fingerprint, approvers, targetAuthor, ownership }) {
  return storedApproval?.snapshot && fingerprint(storedApproval.snapshot) === digest &&
    approvers.includes(storedApproval.actor) &&
    !approvalDenial({ actor: storedApproval.actor, targetAuthor, ownership }) &&
    Number.isFinite(Date.parse(storedApproval.at)) ? storedApproval : null;
}

export function recordedApprovalStatus({ approval, storedApproval, previousApproval, history }) {
  return approval ? 'current' : storedApproval ? 'unverifiable' :
    previousApproval ? 'superseded' : history && !history.nextCursor ? 'missing' : 'unverifiable';
}
