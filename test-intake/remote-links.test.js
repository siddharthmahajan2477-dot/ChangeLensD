import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRemoteLinks } from '../src/evidence/remote-links.js';
test('external links retain real titles and reject unsafe URLs', () => {
 const links=parseRemoteLinks([{object:{title:'Docs',url:'https://example.org/doc'}},{object:{title:'Unsafe',url:'javascript:alert(1)'}}]);
 assert.equal(links[0].url,'https://example.org/doc'); assert.equal(links[1].url,null); assert.throws(() => parseRemoteLinks({}));
});

test('malformed links do not hide other rows and URLs containing credentials are unavailable', () => {
  const links = parseRemoteLinks([null, {object:{url:'https://user:password@example.org/'}}, {object:{url:'https://example.org/'}}]);
  assert.deepEqual(links.map(link=>link.url), [null,null,'https://example.org/']);
});
