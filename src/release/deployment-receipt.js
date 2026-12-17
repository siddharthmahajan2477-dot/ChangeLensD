import { checkDeploymentPassport, publicKeyForPrivate, signEvidence, validateOutcome, verifyEvidence } from './signed-evidence.js';

export function signDeploymentReceipt(observation, passport, { passportKey, deploymentKey, now = Date.now() }) {
  if (!observation || typeof observation !== 'object' || Array.isArray(observation)) {
    throw new Error('Provide the observed deployment result as a JSON object.');
  }
  const approved = verifyEvidence(passport, passportKey);
  const subject = {
    ...approved.subject,
    commit: observation.commit,
    artifact: observation.artifact,
    environment: observation.environment
  };
  const event = validateOutcome({
    kind: 'deployment',
    subject,
    approval: approved.approval,
    state: observation.state,
    deploymentId: observation.deploymentId,
    eventId: observation.eventId,
    startedAt: observation.startedAt,
    at: observation.at,
    controller: observation.controller,
    runUrl: observation.runUrl,
    restored: observation.restored,
    rollbackRequestId: observation.rollbackRequestId
  }, now);
  if (event.state === 'rolled-back' && !event.restored) {
    throw new Error('Provide the commit and artifact digest actually restored by the rollback.');
  }
  const start = Date.parse(event.startedAt);
  const verified = checkDeploymentPassport(passport, passportKey, subject, start);
  if (start < Date.parse(verified.issuedAt) || start > now + 60000) {
    throw new Error('The deployment must start during the approved passport window.');
  }
  if (publicKeyForPrivate(deploymentKey) === passportKey) {
    throw new Error('Use a separate signing key for deployment receipts.');
  }
  return signEvidence({ ...event, passport }, deploymentKey);
}
