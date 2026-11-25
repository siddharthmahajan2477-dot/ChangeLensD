import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTemplate } from '../src/config/template.js';
test('normalizes project-specific checklist names', () => assert.deepEqual(validateTemplate({checks:[' Security review ', 'Tests']}),{version:1,checks:['Security review','Tests']}));
test('rejects duplicates, blanks and excessive templates', () => {
  assert.throws(() => validateTemplate({checks:['Test',' test ']})); assert.throws(() => validateTemplate({checks:[' ']})); assert.throws(() => validateTemplate({checks:Array(21).fill('A')}));
});
