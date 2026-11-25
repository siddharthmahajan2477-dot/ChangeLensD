import { readFile, writeFile } from 'node:fs/promises';
import { brokerOrigin } from '../src/release/pact-matrix.js';

const origin = brokerOrigin(process.argv[2]);
if (!origin) throw new Error('Pass the dedicated broker HTTPS origin without credentials, a path, or a port.');
const manifestFile = new URL('../manifest.yml', import.meta.url);
const manifest = (await readFile(manifestFile, 'utf8')).replace(/\r\n/g, '\n');
if (manifest.includes(`        - ${origin}\n`)) {
  console.log('The Pact Broker origin is already allowed.');
} else {
  const backend = '  external:\n    fetch:\n      backend:\n';
  const scopes = 'permissions:\n  scopes:\n';
  let updated;
  if (manifest.split(backend).length === 2) updated = manifest.replace(backend, backend + `        - ${origin}\n`);
  else if (manifest.split(scopes).length === 2) updated = manifest.replace(scopes, 'permissions:\n' + backend + `        - ${origin}\n  scopes:\n`);
  else throw new Error('Unexpected manifest permissions format. Review it before adding the broker origin.');
  await writeFile(manifestFile, updated, 'utf8');
  console.log('Broker egress is allowed. Set the matching Forge variables before deployment.');
}
