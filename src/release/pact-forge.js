import { fetch, getAppContext } from '@forge/api';
import { assessMatrix, brokerOrigin, matrixRequest } from './pact-matrix.js';

export async function readPactCompatibility(ctx, commit) {
  const mode = ctx.policy.pactMode;
  if (!mode || mode === 'off') return { status: 'disabled', mode: 'off', rows: [] };
  const unknown = message => ({ status: 'unknown', mode, message, rows: [] });
  const config = process.env;
  const origin = brokerOrigin(config.CL_PACT_BROKER_ORIGIN);
  const provider = config.CL_PACT_PROVIDER;
  const token = config.CL_PACT_BROKER_TOKEN;
  if (!origin || typeof provider !== 'string' || !provider.trim() || provider.length > 100 ||
      typeof token !== 'string' || token.length < 8 || /[\r\n]/.test(token) ||
      !config.CL_PACT_INSTALLATION_ID ||
      getAppContext().installationAri.installationId !== config.CL_PACT_INSTALLATION_ID ||
      ctx.projectId !== config.CL_PACT_PROJECT_ID) return unknown('Pact Broker access is not configured for this Jira project.');
  const environment = ctx.policy.pactEnvironment;
  const url = matrixRequest(origin, provider, commit, environment);
  try {
    const response = await fetch(url, {
      method: 'GET', redirect: 'error',
      headers: { Accept: 'application/hal+json', Authorization: `Bearer ${token}` }
    });
    if (!response.ok) return unknown(`Pact Broker could not return results (HTTP ${response.status}).`);
    const text = await response.text();
    if (Buffer.byteLength(text) > 1024 * 1024) return unknown('Pact Broker response exceeded the size limit.');
    const result = assessMatrix(JSON.parse(text), { provider, version: commit, environment, origin });
    return { ...result, mode, provider, environment };
  } catch {
    return unknown('Could not reach Pact Broker or read its response. Check access and egress.');
  }
}
