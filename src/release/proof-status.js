export const proofStatus = Object.freeze({ verified: 'Verified', blocked: 'Blocked', unavailable: 'Unavailable' });

export function incidentProofStatus(criteria = [], maxAgeHours) {
  if (!(maxAgeHours > 0)) return proofStatus.unavailable;
  const now = Date.now();
  const current = criteria.filter(row => {
    const at = Date.parse(row.proofAt ?? row.proof?.at);
    return Number.isFinite(at) && at <= now && now - at < maxAgeHours * 3600000;
  });
  if (current.some(row => row.verdict === 'Regression reproduced')) return proofStatus.blocked;
  if (current.some(row => row.verdict === proofStatus.verified)) return proofStatus.verified;
  return proofStatus.unavailable;
}
