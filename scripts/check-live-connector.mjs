// Usage: node scripts/check-live-connector.mjs render <resource-id> <output.jsonl>
// Set the provider token in the process environment before running.
import { appendFileSync } from 'node:fs';
import { inspectHostedDeployment } from '../src/release/hosted-cloud.js';

const providers = {
  render: { key: 'service', credential: 'RENDER_API_KEY', valid: /^srv-[a-z0-9]+$/ },
  netlify: { key: 'site', credential: 'NETLIFY_AUTH_TOKEN', valid: /^[0-9a-f-]{36}$/i },
  digitalocean: { key: 'app', credential: 'DIGITALOCEAN_ACCESS_TOKEN', valid: /^[0-9a-f-]{36}$/i }
};

const [provider, resourceId, output] = process.argv.slice(2);
if (!Object.hasOwn(providers, provider) || !providers[provider].valid.test(resourceId ?? '') || !output) {
  throw new Error('Supply a supported provider (render, netlify, digitalocean), its resource ID and an output JSONL path.');
}

const { key, credential } = providers[provider];
const token = process.env[credential];
let error = null;
if (!token) {
  error = 'Missing ' + credential + '. No provider request was sent.';
} else {
  try {
    const observed = await inspectHostedDeployment({ provider, [key]: resourceId, token }, async (url, bearer) => {
      const response = await fetch(url, {
        headers: { Authorization: 'Bearer ' + bearer, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error('Provider returned HTTP ' + response.status + '.');
      return response.json();
    });
    if (observed.status !== 'observed') error = 'The connector could not establish an active deployment.';
  } catch (failure) {
    error = /^Provider returned HTTP [0-9]{3}[.]$/.test(failure.message)
      ? failure.message : 'Provider response could not be read.';
  }
}
const row = { provider, resourceId, timestamp: new Date().toISOString(), result: error ? 'fail' : 'pass', error };
appendFileSync(output, JSON.stringify(row) + '\n', 'utf8');
console.log(JSON.stringify(row));
process.exitCode = error ? 1 : 0;
