import { evidenceDeadline } from './verdict.js';
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';

const wire = /^[A-Za-z0-9_-]+$/;
const digest = /^sha256:[a-f\d]{64}$/;
const sha = /^[a-f\d]{40}$/;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const numericId = value => typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value);
const label = value => typeof value === 'string' && value.length > 0 && value.length <= 150 && !/[\u0000-\u001f]/.test(value);
const safeTime = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) && Number.isFinite(Date.parse(value));

function edKey(encoded, privateKey = false) {
  if (typeof encoded !== 'string' || encoded.length > 256 || !wire.test(encoded)) throw new Error('Invalid signing key encoding.');
  const options = { key: Buffer.from(encoded, 'base64url'), format: 'der', type: privateKey ? 'pkcs8' : 'spki' };
  const key = privateKey ? createPrivateKey(options) : createPublicKey(options);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('An Ed25519 signing key is required.');
  return key;
}
export function validatePublicKey(encoded) {
  edKey(encoded);
  return encoded;
}
export function publicKeyForPrivate(encoded) {
  return createPublicKey(edKey(encoded, true)).export({ type: 'spki', format: 'der' }).toString('base64url');
}
export function signEvidence(statement, key) {
  const part = Buffer.from(JSON.stringify(statement)).toString('base64url');
  const signature = sign(null, Buffer.from('changelens.v1.' + part), edKey(key, true)).toString('base64url');
  return `cl1.${part}.${signature}`;
}
export function verifyEvidence(token, key) {
  if (typeof token !== 'string' || token.length > 12000) throw new Error('Invalid signed envelope.');
  const [version, part, signature, extra] = token.split('.');
  if (version !== 'cl1' || !part || !signature || extra !== undefined || !wire.test(part) || !wire.test(signature) ||
      Buffer.from(signature, 'base64url').length !== 64 ||
      !verify(null, Buffer.from('changelens.v1.' + part), edKey(key), Buffer.from(signature, 'base64url'))) {
    throw new Error('Evidence signature could not be verified.');
  }
  const value = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid signed statement.');
  return value;
}

export function validateSubject(subject) {
  const { installationId, projectId, issueKey, commit, provider, repoId, repoUuid, runId, artifact, environment } = subject ?? {};
  const github = provider === 'github';
  const validRepository = github ? repoUuid === undefined && numericId(repoId) && numericId(runId) :
    provider === undefined && repoId === undefined && [repoUuid, runId].every(value => typeof value === 'string' && uuid.test(value));
  if (typeof installationId !== 'string' || !uuid.test(installationId) || !validRepository ||
      typeof projectId !== 'string' || !/^\d{1,20}$/.test(projectId) ||
      typeof issueKey !== 'string' || !/^[A-Z][A-Z0-9_]*-\d+$/.test(issueKey) ||
      typeof commit !== 'string' || !sha.test(commit) ||
      typeof artifact !== 'string' || !digest.test(artifact) || !label(environment)) throw new Error('Invalid release subject.');
  return { installationId, projectId, issueKey, commit, ...(github ? { provider, repoId } : { repoUuid }), runId, artifact, environment };
}
export function sameSubject(left, right) {
  return JSON.stringify(validateSubject(left)) === JSON.stringify(validateSubject(right));
}
export function validateBuild(statement, context, maxAgeHours, now = Date.now()) {
  const subject = validateSubject(statement.subject);
  if (statement.kind !== 'build' || !sameSubject(subject, context) || !safeTime(statement.at) ||
      Date.parse(statement.at) > now + 60000 || now > evidenceDeadline(Date.parse(statement.at), maxAgeHours)) {
    throw new Error('Build attestation does not match the current release or has expired.');
  }
  return { subject, builtAt: statement.at };
}
export function checkDeploymentPassport(token, key, expected, now = Date.now()) {
  const passport = verifyEvidence(token, key);
  const subject = validateSubject(passport.subject);
  if (passport.kind !== 'passport' || typeof passport.approval !== 'string' || !/^[a-f\d]{64}$/.test(passport.approval) ||
      typeof passport.policy !== 'string' || !/^[a-f\d]{64}$/.test(passport.policy) || !sameSubject(subject, expected) ||
      !safeTime(passport.issuedAt) || !safeTime(passport.expiresAt) || Date.parse(passport.expiresAt) <= now ||
      Date.parse(passport.issuedAt) > now + 60000 ||
      Date.parse(passport.expiresAt) <= Date.parse(passport.issuedAt) ||
      Date.parse(passport.expiresAt) - Date.parse(passport.issuedAt) > 10 * 60000) {
    throw new Error('Passport is expired, invalid, or does not match the artifact and deployment target.');
  }
  return { subject, approval: passport.approval, policy: passport.policy, issuedAt: passport.issuedAt, expiresAt: passport.expiresAt };
}

export function validateOutcome(value, now = Date.now()) {
  const subject = validateSubject(value.subject);
  const states = value.kind === 'deployment' ? ['deployed', 'failed', 'rolled-back'] :
    value.kind === 'rollout' ? ['healthy', 'failed', 'inconclusive'] : [];
  if (!states.includes(value.state) || !safeTime(value.at) || Date.parse(value.at) > now + 60000 ||
      now - Date.parse(value.at) > 14 * 86400000 ||
      typeof value.approval !== 'string' || !/^[a-f\d]{64}$/.test(value.approval) ||
      !label(value.deploymentId) || !label(value.eventId)) throw new Error('Invalid deployment or rollout outcome.');
  if (value.kind === 'deployment' && (!safeTime(value.startedAt) || Date.parse(value.startedAt) > Date.parse(value.at))) {
    throw new Error('Deployment evidence needs a valid start time.');
  }
  let runUrl = null;
  if (value.runUrl) {
    const url = new URL(value.runUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.href.length > 500) throw new Error('Use a safe HTTPS run link.');
    runUrl = url.href;
  }
  const metrics = value.metrics ?? [];
  if (!Array.isArray(metrics) || metrics.length > 20 || (value.kind === 'rollout' && value.state === 'healthy' && !metrics.length)) {
    throw new Error('Provide up to 20 rollout metrics.');
  }
  const summary = metrics.map(metric => {
    if (!label(metric?.name) || !['passed', 'failed', 'inconclusive'].includes(metric.status) ||
        (metric.value !== null && !Number.isFinite(metric.value)) ||
        (metric.threshold !== null && !label(metric.threshold))) throw new Error('Invalid rollout metric.');
    return { name: metric.name, status: metric.status, value: metric.value, threshold: metric.threshold };
  });
  if (value.kind === 'rollout' && value.state === 'healthy' && summary.some(metric => metric.status !== 'passed')) {
    throw new Error('A healthy rollout requires passing metrics.');
  }
  let restored;
  if (value.restored !== undefined) {
    if (value.kind !== 'deployment' || value.state !== 'rolled-back' ||
        typeof value.restored?.commit !== 'string' || !sha.test(value.restored.commit) ||
        typeof value.restored?.artifact !== 'string' || !digest.test(value.restored.artifact)) {
      throw new Error('Only a rollback may include the restored commit and artifact digest.');
    }
    restored = { commit: value.restored.commit, artifact: value.restored.artifact };
  }
  if (value.rollbackRequestId !== undefined && (value.kind !== 'deployment' || value.state !== 'rolled-back' ||
      typeof value.rollbackRequestId !== 'string' || !uuid.test(value.rollbackRequestId))) {
    throw new Error('Invalid rollback request ID.');
  }
  if (value.controller !== undefined && (value.kind !== 'deployment' || !label(value.controller))) {
    throw new Error('Use a valid deployment controller name.');
  }
  return { kind: value.kind, subject, approval: value.approval, state: value.state, at: value.at,
    deploymentId: value.deploymentId, eventId: value.eventId, runUrl, metrics: summary,
    ...(value.kind === 'deployment' ? { startedAt: value.startedAt } : {}),
    ...(restored ? { restored } : {}), ...(value.rollbackRequestId ? { rollbackRequestId:value.rollbackRequestId } : {}),
    ...(value.controller === undefined ? {} : { controller: value.controller }) };
}
