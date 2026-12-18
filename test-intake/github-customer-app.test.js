import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';

const forgeApi = 'data:text/javascript,' + encodeURIComponent(
  'export default { fetch: (...args) => globalThis.githubAppTestFetch(...args) };'
);
const forgeKvs = 'data:text/javascript,' + encodeURIComponent(
  'export const kvs = { getSecret: async key => globalThis.githubAppTestSecrets.get(key), ' +
  'setSecret: async (key, value) => globalThis.githubAppTestSecrets.set(key, value) };'
);

test('customer GitHub App saves only verified credentials and requests a repo-scoped token', async () => {
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === '@forge/api') return { shortCircuit: true, url: forgeApi };
    if (specifier === '@forge/kvs') return { shortCircuit: true, url: forgeKvs };
    return nextResolve(specifier, context);
  } });
  const secrets = new Map();
  globalThis.githubAppTestSecrets = secrets;
  try {
    const { bindGitHubApp, savedGitHubAppToken } = await import('../src/release/github-app.js');
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const privateKey = keys.privateKey.export({ format: 'pem', type: 'pkcs8' });
    const details = { appId: '42', installationId: '43', privateKey };
    const policy = { githubRepoId: '44' };
    let requests = 0;
    globalThis.githubAppTestFetch = async (url, options) => {
      requests++;
      assert.equal(url, 'https://api.github.com/app/installations/43/access_tokens');
      assert.deepEqual(JSON.parse(options.body), {
        repository_ids: [44],
        permissions: { actions: 'read', contents: 'read', pull_requests: 'read' }
      });
      const [header, claims, signature] = options.headers.Authorization.replace(/^Bearer /, '').split('.');
      assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).iss, details.appId);
      assert.ok(verify('RSA-SHA256', Buffer.from(header + '.' + claims), keys.publicKey, Buffer.from(signature, 'base64url')));
      return { status: 201, json: async () => ({ token: 'synthetic-installation-token' }) };
    };
    assert.equal(await savedGitHubAppToken('100', '44'), undefined);
    await bindGitHubApp('100', policy, details, async () => ({ status: 'unavailable' }));
    assert.equal(secrets.size, 0);
    const result = await bindGitHubApp('100', policy, details, async token => {
      assert.equal(token, 'synthetic-installation-token');
      return { status: 'connected' };
    });
    assert.deepEqual(result, { status: 'connected', provider: 'github' });
    assert.equal(await savedGitHubAppToken('100', '44'), 'synthetic-installation-token');
    assert.equal(await savedGitHubAppToken('101', '44'), undefined);
    assert.equal(await savedGitHubAppToken('100', '45'), undefined);
    assert.equal(requests, 3);
    globalThis.githubAppTestFetch = async () => ({ status: 403 });
    assert.equal(await savedGitHubAppToken('100', '44'), null);
  } finally {
    hooks.deregister();
    delete globalThis.githubAppTestFetch;
    delete globalThis.githubAppTestSecrets;
  }
});
