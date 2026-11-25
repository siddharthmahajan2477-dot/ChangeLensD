import test from 'node:test';
import assert from 'node:assert/strict';
import { appendPageUpdate } from '../src/confluence/append.js';

const payload = { pageId: '42', version: 2, text: 'QA <done> & reviewed\nNext step', confirmed: true };
const page = { id: '42', title: 'Plan', status: 'current', version: 2, content: '<p>Existing</p>' };
const read = async () => ({ status: 'available', page });

test('appends escaped plain text using the next Confluence version', async () => {
  const result = await appendPageUpdate(payload, {
    read,
    update: async (id, data) => {
      assert.equal(id, '42');
      assert.equal(data.title, 'Plan');
      assert.equal(data.body.value, '<p>Existing</p><p>QA &lt;done&gt; &amp; reviewed<br />Next step</p>');
      assert.equal(data.version.number, 3);
      return { ok: true, json: async () => ({ id: '42', version: { number: 3 } }) };
    }
  });
  assert.deepEqual(result, { status: 'published', version: 3 });
});

test('blocks stale, unconfirmed, draft and truncated updates before the write', async () => {
  let writes = 0;
  const update = async () => { writes++; };
  for (const [input, overrides, status] of [
    [{ version: 1 }, {}, 'conflict'],
    [{ confirmed: false }, {}, 'invalid'],
    [{}, { status: 'draft' }, 'invalid'],
    [{}, { truncated: true }, 'invalid']
  ]) {
    const result = await appendPageUpdate({ ...payload, ...input }, {
      read: async () => ({ status: 'available', page: { ...page, ...overrides } }),
      update
    });
    assert.equal(result.status, status);
  }
  assert.equal(writes, 0);
});

test('distinguishes an update conflict from an uncertain write', async () => {
  for (const [status, expected] of [[409, 'conflict'], [503, 'unknown']]) {
    const result = await appendPageUpdate(payload, { read, update: async () => ({ status, ok: false }) });
    assert.equal(result.status, expected);
  }
});
