import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
const sourceRoot = new URL('../src/', import.meta.url);

test('registration and OAuth client identifiers must come from deploy configuration', () => {
  assert.match(manifest, /^  id: \$\{CHANGE_LENS_FORGE_APP_ID\}$/m);
  for (const key of ['CHANGE_LENS_BITBUCKET_CLIENT_ID', 'CHANGE_LENS_GMAIL_CLIENT_ID']) {
    assert.ok(manifest.includes('clientId: ${' + key + '}'));
  }
  for (const key of ['CHANGE_LENS_FORGE_APP_ID', 'CHANGE_LENS_BITBUCKET_CLIENT_ID', 'CHANGE_LENS_GMAIL_CLIENT_ID']) {
    assert.match(manifest, new RegExp('^    - ' + key + '$', 'm'));
  }
});

test('production code contains no demo tenant, fake endpoint, or literal deploy identifier', () => {
  const forbidden = /\bcltest(?:-\d+)?\b|\bone-atlas-tdnn\b|https?:\/\/(?:[a-z\d-]+\.)*example\.(?:com|org|net)\b|\bhttpbingo\.org\b|\.apps\.googleusercontent\.com\b|ari:cloud:ecosystem::app\/[\da-f]{8}-[\da-f-]{27}/i;
  assert.doesNotMatch(manifest, forbidden, 'manifest.yml');
  for (const name of readdirSync(sourceRoot, { recursive: true }).filter(name => /\.(?:c?js|mjs|css|html)$/.test(name))) {
    assert.doesNotMatch(readFileSync(new URL(name.replaceAll('\\', '/'), sourceRoot), 'utf8'), forbidden, name);
  }
});
