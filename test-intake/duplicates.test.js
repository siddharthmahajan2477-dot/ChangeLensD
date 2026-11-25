import test from 'node:test';
import assert from 'node:assert/strict';
import { possibleDuplicates } from '../src/intake/duplicates.js';
test('finds exact normalized summary matches, without automatically merging', () => {
  const issues = [{key:'CL-1',fields:{summary:'  PAYMENT   API ', status:{name:'To Do'}}},{key:'CL-2',fields:{summary:'Payment API follow-up'}}];
  assert.deepEqual(possibleDuplicates('payment api',issues), [{key:'CL-1',summary:'  PAYMENT   API ',status:'To Do'}]);
});
test('rejects empty summaries and handles missing fields', () => {
  assert.throws(() => possibleDuplicates('',[]));
  assert.deepEqual(possibleDuplicates('hello',[{fields:{}},{}]),[]);
});
