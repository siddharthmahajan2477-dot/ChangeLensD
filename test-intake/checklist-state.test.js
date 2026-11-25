import test from 'node:test';
import assert from 'node:assert/strict';
import { validateChecklist } from '../src/evidence/readiness.js';
import { stateComment, latestChecklist } from '../src/evidence/checklist-state.js';
const assessment = validateChecklist({checks:[{name:'QA review',status:'pending',reference:''}]});
const comment = (id, parent, options = {}) => ({id, body:stateComment(assessment,parent).body, created:'2026-11-23T00:00:00Z',updated:'2026-11-23T00:00:00Z',...options});
test('restores latest structured snapshot and retains parent identity', () => {
 const result=latestChecklist({total:2,comments:[comment('2','1'),comment('1',null)]});
 assert.equal(result.status,'found'); assert.equal(result.commentId,'2'); assert.equal(result.checks[0].status,'pending');
});
test('never treats incomplete history, malformed snapshots, or simultaneous branches as current', () => {
 assert.equal(latestChecklist({total:101,comments:[comment('1',null)]}).status,'incomplete');
 assert.equal(latestChecklist({total:2,comments:[comment('3','1'),comment('2','1')]}).status,'conflict');
 const broken=comment('1',null); broken.body.content.at(-1).content[0].text='bad';
 assert.equal(latestChecklist({total:1,comments:[broken]}).status,'invalid');
});
test('old unstructured comments remain history, not interpreted as current state', () => {
 assert.equal(latestChecklist({total:1,comments:[{id:'1',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'[ChangeLens review v1]'}]}]}}]}).status,'none');
});

test('edited and disconnected comment chains fail closed', () => {
 const edited=comment('1',null,{updated:'2026-11-24T00:00:00Z'});
 assert.equal(latestChecklist({total:1,comments:[edited]}).status,'invalid');
 assert.equal(latestChecklist({total:1,comments:[comment('2','missing')]}).status,'conflict');
});
