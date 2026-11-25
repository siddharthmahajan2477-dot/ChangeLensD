import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAttachments } from '../src/evidence/attachments.js';
test('reports missing attachment data as unknown', () => assert.deepEqual(parseAttachments({fields:{}}),{available:false,items:[]}));
test('retains actual Jira metadata without claiming verification', () => {
 const result=parseAttachments({fields:{attachment:[{filename:'run.txt',size:42,author:{displayName:'Tester'},created:'2026-11-23'}]}});
 assert.equal(result.items[0].name,'run.txt'); assert.equal(result.items[0].size,42); assert.equal(result.items[0].author,'Tester');
});
