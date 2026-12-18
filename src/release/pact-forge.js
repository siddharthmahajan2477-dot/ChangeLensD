import { fetch, getAppContext } from '@forge/api';
import { customerCloudEndpoint } from './customer-cloud.js';
import { kvs } from '@forge/kvs';
import { assessMatrix, brokerOrigin, matrixRequest } from './pact-matrix.js';

const credentialKey = projectId => 'cl-pact-credential:' + projectId;
const approvedOrigin = () => brokerOrigin(process.env.CL_PACT_BROKER_ORIGIN);
const tokenValid = token => typeof token === 'string' && /^[!-~]{8,512}$/.test(token);
const providerValid = value => typeof value === 'string' && value.length > 0 && value.length <= 100 &&
  !/[\x00-\x1f\x7f]/.test(value) && !['.', '..'].includes(value);

function brokerRead(url, token) {
  return fetch(url, { method: 'GET', redirect: 'error',
    headers: { Accept: 'application/hal+json', Authorization: `Bearer ${token}` } });
}

export async function savePactCredential({ context, payload }) {
  const origin = payload.origin === undefined ? approvedOrigin() : customerCloudEndpoint(payload.origin)?.origin;
  if (!origin || !brokerOrigin(origin)) return { status: 'unavailable', message: 'Enter a public HTTPS Pact Broker origin.' };
  const provider = typeof payload.provider === 'string' ? payload.provider.trim() : '';
  if (!providerValid(provider) || !tokenValid(payload.token)) {
    return { status: 'unavailable', message: 'Enter a Pacticipant name and read-only broker token.' };
  }
  try {
    const response = await brokerRead(origin + '/pacticipants/' + encodeURIComponent(provider), payload.token);
    if (!response.ok) return { status: 'unavailable', message: `Pact Broker rejected the read (HTTP ${response.status}).` };
    const text = await response.text();
    if (Buffer.byteLength(text) > 1024 * 1024 || JSON.parse(text).name !== provider) {
      return { status: 'unavailable', message: 'Pact Broker did not return the requested Pacticipant.' };
    }
  } catch {
    return { status: 'unavailable', message: 'Could not verify this Pacticipant. Check the broker, token and Forge egress.' };
  }
  await kvs.setSecret(credentialKey(context.extension.project.id), { origin, provider, token: payload.token });
  return { status: 'connected', message: 'Pact Broker access verified and saved. Check an issue to load its compatibility evidence.' };
}

async function credentials(projectId) {
  const saved = await kvs.getSecret(credentialKey(projectId));
  if (saved && brokerOrigin(saved.origin) && providerValid(saved.provider) && tokenValid(saved.token)) return saved;
  const origin = approvedOrigin();
  if (!origin) return null;
  const config = process.env;
  if (!config.CL_PACT_INSTALLATION_ID ||
      getAppContext().installationAri.installationId !== config.CL_PACT_INSTALLATION_ID ||
      projectId !== config.CL_PACT_PROJECT_ID || !providerValid(config.CL_PACT_PROVIDER) ||
      !tokenValid(config.CL_PACT_BROKER_TOKEN)) return null;
  return { origin, provider: config.CL_PACT_PROVIDER, token: config.CL_PACT_BROKER_TOKEN };
}

export async function readPactCompatibility(ctx, commit) {
  const mode = ctx.policy.pactMode;
  if (!mode || mode === 'off') return { status: 'disabled', mode: 'off', rows: [] };
  const unknown = message => ({ status: 'unknown', mode, message, rows: [] });
  const current = await credentials(ctx.projectId);
  if (!current) return unknown('Pact Broker access is not configured for this Jira project.');
  const { origin, provider, token } = current;
  const environment = ctx.policy.pactEnvironment;
  try {
    const response = await brokerRead(matrixRequest(origin, provider, commit, environment), token);
    if (!response.ok) return unknown(`Pact Broker could not return results (HTTP ${response.status}).`);
    const text = await response.text();
    if (Buffer.byteLength(text) > 1024 * 1024) return unknown('Pact Broker response exceeded the size limit.');
    const result = assessMatrix(JSON.parse(text), { provider, version: commit, environment, origin });
    return { ...result, mode, provider, environment };
  } catch {
    return unknown('Could not reach Pact Broker or read its response. Check access and egress.');
  }
}
