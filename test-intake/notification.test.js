import test from 'node:test';
import assert from 'node:assert/strict';
import { reminderBody } from '../src/evidence/notification.js';
test('notification is scoped to current assignee and omits sensitive details', () => {
 const body=reminderBody('CLTEST-3'); assert.equal(body.to.assignee,true); assert.equal(body.to.watchers,false); assert.match(body.textBody,/CLTEST-3/); assert.equal('htmlBody' in body,false);
 assert.throws(() => reminderBody('../other')); assert.throws(() => reminderBody('X-1\nextra'));
});
