import test from 'node:test';
import assert from 'node:assert/strict';
import { mountDemoSample } from '../src/navigation/demo-sample.js';
import { verifyEvidence } from '../src/release/signed-evidence.js';

test('sample opens without context and removal clears all rendered fixture records', () => {
  const document = { createElement: () => ({
    children: [], setAttribute() {}, focus() { this.focused = true; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }
  }) };
  const host = document.createElement();
  mountDemoSample(document, host);
  const [open, content] = host.children[0].children;
  assert.equal(content.hidden, true);
  open.onclick();
  const [, remove, ...records] = content.children;
  assert.equal(records.length, 5);
  assert.ok(records.every(record => /fixture/i.test(record.children[0].textContent)));
  assert.throws(() => verifyEvidence(records[2].children[1].textContent, ''));
  remove.onclick();
  assert.equal(content.hidden, true);
  assert.deepEqual(content.children, []);
  assert.equal(open.focused, true);
  assert.equal(open.hidden, false);
  assert.deepEqual(host.children[0].children, [open, content]);
});