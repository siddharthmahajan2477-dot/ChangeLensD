import { createHash } from 'node:crypto';

export function summarizeDeploymentRecords({ rows, partial }, environment) {
  const records = rows.filter(row => !environment || row.subject.environment === environment);
  const deployment = records.find(row => row.kind === 'deployment');
  const artifact = deployment?.state === 'deployed' ? deployment.subject.artifact :
    deployment?.state === 'rolled-back' ? deployment.restored?.artifact : null;
  const verification = partial || !artifact ? null : {
    receipt: createHash('sha256').update(JSON.stringify([
      deployment.kind, deployment.approval, deployment.deploymentId, deployment.eventId, deployment.at,
      deployment.subject.environment, artifact
    ])).digest('hex'),
    environment: deployment.subject.environment,
    artifact
  };
  return { records, deployment: deployment ?? null, partial, verification };
}

export function manualCloudObservation(input, expected) {
  if (!expected || input?.receipt !== expected.receipt) {
    throw new Error('Deployment evidence changed. Refresh before confirming.');
  }
  const digest = input.digest;
  const revision = typeof input.revision === 'string' ? input.revision.trim() : '';
  if (typeof digest !== 'string' || !/^sha256:[a-f\d]{64}$/.test(digest) ||
      !revision || revision.length > 150 || /[\x00-\x1f]/.test(revision)) {
    throw new Error('Enter the observed cloud revision and its full sha256 artifact digest.');
  }
  return { ...expected, observedDigest: digest, revision, status: digest === expected.artifact ? 'match' : 'mismatch' };
}
