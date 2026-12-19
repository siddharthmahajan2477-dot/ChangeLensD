import { computeVerdict, proofStatus } from './verdict.js';

export { proofStatus };

export function incidentProofStatus(criteria = [], maxAgeHours) {
  return proofStatus[computeVerdict({ criteria }, { maxAgeHours }).state.toLowerCase()];
}

export function currentCriterion(row, maxAgeHours) {
  if (row.verdict !== proofStatus.verified || incidentProofStatus([row], maxAgeHours) === proofStatus.verified) return row;
  return { ...row, verdict: proofStatus.unavailable,
    reason: 'Stored proof is outside the current evidence window or its timestamp is unavailable.' };
}

export function incidentProofLabel(criteria, maxAgeHours, displayCriterion) {
  const { state, criterionName } = computeVerdict({ criteria }, { maxAgeHours });
  return state === 'VERIFIED' ? 'Proof verified — this criterion, this candidate' :
    'Proof ' + state.toLowerCase() + ' — ' + (criterionName ? displayCriterion(criterionName) : 'criterion unavailable');
}
