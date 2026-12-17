import { readFile, writeFile } from 'node:fs/promises';

const clientId = process.argv[2];
if (!/^[A-Za-z0-9_-]{5,128}$/.test(clientId ?? '')) {
  throw new Error('Pass the Bitbucket OAuth consumer key. Configure the secret separately in Forge.');
}
const path = new URL('../manifest.yml', import.meta.url);
const manifest = (await readFile(path, 'utf8')).replace(/\r\n/g, '\n');
const resolver = '    - key: changelens-resolver\n      handler: index.handler\n';
const permissions = '      backend:\n        - address: https://api.postmarkapp.com\n';
if ([resolver, permissions].some(block => manifest.split(block).length !== 2) ||
    /^providers:|^remotes:|changelens-bitbucket/m.test(manifest)) {
  throw new Error('The manifest already has OAuth configuration or changed structure. Review before merging Bitbucket settings.');
}
const provider = `
providers:
  auth:
    - key: changelens-bitbucket
      name: Bitbucket Cloud
      type: oauth2
      clientId: '${clientId}'
      scopes:
        - account
        - repository
        - pullrequest
        - pipeline
      remotes:
        - bitbucket-cloud-api
      bearerMethod: authorization-header
      actions:
        authorization:
          remote: bitbucket-cloud-auth
          path: /site/oauth2/authorize
        exchange:
          remote: bitbucket-cloud-auth
          path: /site/oauth2/access_token
          useBasicAuth: true
        refreshToken:
          remote: bitbucket-cloud-auth
          path: /site/oauth2/access_token
          useBasicAuth: true
        retrieveProfile:
          remote: bitbucket-cloud-api
          path: /2.0/user
          resolvers:
            id: uuid
            displayName: display_name
remotes:
  - key: bitbucket-cloud-api
    baseUrl: https://api.bitbucket.org
  - key: bitbucket-cloud-auth
    baseUrl: https://bitbucket.org
`;
const updated = manifest
  .replace(resolver, resolver + '      providers:\n        auth:\n          - changelens-bitbucket\n')
  .replace(permissions, permissions+'        - address: https://api.bitbucket.org\n        - address: https://bitbucket.org\n');
await writeFile(path, updated.trimEnd() + '\n' + provider, 'utf8');
console.log('Bitbucket provider added to manifest.yml. Use Forge to configure the consumer secret.');
