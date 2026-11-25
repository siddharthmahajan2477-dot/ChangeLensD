import test from 'node:test';
import assert from 'node:assert/strict';
import { readPage } from '../src/confluence/page.js';
function response(status, body) { return { status, ok: status >= 200 && status < 300, json: async () => body }; }
test('returns authorized response including version and content without interpretation', async () => {
  const result = await readPage({pageId:'123'}, {requestPage: async (id) => { assert.equal(id,'123'); return response(200, {id:'123',title:'Review guide',version:{number:4},body:{storage:{value:'<p>Actual page</p>'}}}); }});
  assert.deepEqual(result, {status:'available',page:{id:'123',title:'Review guide',version:4,contentFormat:'confluence-storage',content:'<p>Actual page</p>',truncated:false}});
});
test('invalid page IDs cannot reach the adapter', async () => {
  let called = false; const deps={requestPage:async()=>{called=true;}};
  for (const pageId of ['../other','123?x=1','',123,'1'.repeat(21)]) assert.equal((await readPage({pageId},deps)).status,'invalid');
  assert.equal(called,false);
});
test('inaccessible and absent pages are indistinguishable and never treated as empty content', async () => {
  const get=(status)=>readPage({pageId:'123'},{requestPage:async()=>response(status,{})});
  assert.deepEqual(await get(403),await get(404)); assert.equal((await get(401)).status,'unavailable');
  assert.equal((await get(429)).status,'unavailable'); assert.equal((await get(500)).status,'unavailable');
  await assert.rejects(readPage({pageId:'123'},{requestPage:async()=>{throw Error('authorization required');}}), /authorization required/);
});
test('missing body remains unknown and oversized body is explicitly marked truncated', async () => {
  const get=(body)=>readPage({pageId:'123'},{requestPage:async()=>response(200,{id:'123',title:'Page',...body})});
  const missing=await get({}); assert.equal(missing.page.content,null); assert.equal(missing.page.version,null);
  const long=await get({body:{storage:{value:'x'.repeat(40001)}}}); assert.equal(long.page.content.length,40000); assert.equal(long.page.truncated,true);
  assert.equal((await readPage({pageId:'123'},{requestPage:async()=>response(200,{id:'456',title:'Other'})})).status,'unavailable');
});
