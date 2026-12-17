import { isDeepStrictEqual } from 'node:util';

export function canApproveCloudRollback({ request, requestId, actor, approvers, target, workflow }) {
  return Boolean(target && request?.status === 'requested' && requestId === request.id &&
    actor && request.requester !== actor && approvers.includes(actor) &&
    isDeepStrictEqual(request.target,target) && request.workflow === workflow);
}

export function rollbackCandidate(report) {
  if (report.partial || report.deployment?.state !== 'deployed' || !report.verification) return null;
  const current = report.deployment;
  const rolledBack = new Set(report.records.filter(event => event.kind === 'deployment' && event.state === 'rolled-back')
    .map(event => JSON.stringify([event.approval,event.deploymentId])));
  const target = report.records.find(event => event.kind === 'deployment' && event.state === 'deployed' &&
    event.deploymentId !== current.deploymentId && Date.parse(event.at) < Date.parse(current.at) &&
    event.subject.artifact !== current.subject.artifact && !rolledBack.has(JSON.stringify([event.approval,event.deploymentId])));
  if (!target) return null;
  return { receipt:report.verification.receipt, deploymentId:current.deploymentId, approval:current.approval,
    currentArtifact:current.subject.artifact, artifact:target.subject.artifact, commit:target.subject.commit, environment:current.subject.environment };
}

export function rollbackStatus(request, report) {
  if (!request || !['dispatched','dispatch-unconfirmed','dispatching'].includes(request.status)) return request;
  const receipt = report.records.find(event => event.kind === 'deployment' && event.state === 'rolled-back' &&
    event.rollbackRequestId === request.id && event.approval === request.target.approval &&
    event.deploymentId === request.target.deploymentId && event.restored?.artifact === request.target.artifact &&
    event.restored?.commit === request.target.commit && Date.parse(event.at) >= Date.parse(request.approvedAt));
  return receipt ? { ...request, status:'verified', receiptAt:receipt.at } : request;
}
