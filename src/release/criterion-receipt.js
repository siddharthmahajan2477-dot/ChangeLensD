import { proofStatus } from './proof-status.js';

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
