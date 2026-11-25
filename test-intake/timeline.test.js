import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChangelog } from '../src/evidence/timeline.js';
test('timeline preserves real before and after values and missing data', () => {
 const data = parseChangelog({total:80,startAt:30,values:[{id:'1',author:{displayName:'Tester'},created:'2026-11-23T10:00:00Z',items:[{field:'status',fromString:'To Do',toString:'Done'},{field:'assignee',fromString:null,toString:'User'}]}]});
 assert.equal(data.startAt,30); assert.equal(data.events[0].changes[0].before,'To Do'); assert.equal(data.events[0].changes[1].before,null);
 assert.throws(() => parseChangelog({}));
});
