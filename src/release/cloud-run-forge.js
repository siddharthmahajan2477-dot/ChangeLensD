import api, { getAppContext } from '@forge/api';
import { sign } from 'node:crypto';
import { cloudRunTarget, inspectCloudRun } from './cloud-run.js';

const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

export async function liveCloudRun(projectId, environment, expected) {
  const missing = { status: 'unavailable', reason: 'A deployment admin must connect Cloud Run for this Jira project and environment.' };
  if (!environment) return missing;
  try {
    const installation = getAppContext().installationAri.installationId;
    const entries = JSON.parse(process.env.CL_CLOUD_RUN_CONNECTIONS || '[]');
    if (!Array.isArray(entries)) return missing;
    const matches = entries.filter(item => item?.installationId === installation &&
      String(item.projectId) === String(projectId) && item.environment === environment);
    const config = matches.length === 1 ? matches[0] : null;
    return await inspectCloudRunConnection(config, expected);
  } catch {
    return missing;
  }
}

export async function inspectCloudRunConnection(config, expected, fetchCloud = (...args)=>api.fetch(...args)) {
  const missing = { status: 'unavailable', reason: 'Cloud Run credential or service mapping is invalid.' };
  try {
    if (!cloudRunTarget(config) || typeof config.clientEmail !== 'string' || typeof config.privateKey !== 'string') return missing;
    const token = await googleServiceToken(config,fetchCloud,'https://www.googleapis.com/auth/cloud-platform');
    if (!token) return { status:'unavailable', reason:'Cloud Run credential could not be authorized.' };
    return await inspectCloudRun(async path => {
      const result = await fetchCloud('https://run.googleapis.com/v2/' + path, {
        redirect: 'error', headers: { Authorization:'Bearer ' + token, Accept:'application/json' }
      });
      return result.ok ? result.json() : null;
    }, config, expected);
  } catch {
    return { status:'unavailable', reason:'Cloud Run access or live evidence is unavailable.' };
  }
}

export async function googleServiceToken(config,fetchCloud,scope) {
  const now = Math.floor(Date.now() / 1000);
  const input = encode({ alg:'RS256', typ:'JWT' }) + '.' + encode({
    iss: config.clientEmail, scope,
    aud: tokenEndpoint, iat: now, exp: now + 300
  });
  const assertion = input + '.' + sign('RSA-SHA256', Buffer.from(input), config.privateKey).toString('base64url');
  const response = await fetchCloud(tokenEndpoint, {
    method: 'POST', redirect: 'error', headers: {'Content-Type':'application/x-www-form-urlencoded'},
    body: new URLSearchParams({ grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString()
  });
  if (!response.ok) return null;
  const { access_token: token } = await response.json();
  return typeof token === 'string' && token ? token : null;
}
