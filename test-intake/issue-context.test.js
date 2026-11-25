import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeIssue } from '../src/evidence/issue-context.js';
test('keeps subtask and link direction, without inventing missing data', () => {
 const result = summarizeIssue({ key:'CL-1', fields:{ summary:'API change', status:{name:'To Do'}, subtasks:[{key:'CL-2',fields:{summary:'Test',status:{name:'Done'}}}], issuelinks:[{type:{outward:'blocks'},outwardIssue:{key:'CL-3',fields:{summary:'Consumer',status:{name:'In Progress'}}}}] }});
 assert.equal(result.subtasks[0].relationship, 'Subtask'); assert.equal(result.links[0].relationship, 'blocks'); assert.equal(result.assignee, 'Unassigned or unavailable');
 assert.equal(result.linksAvailable, true); assert.equal(result.subtasksAvailable, true);
});
test('missing Jira relationship fields are reported as unavailable', () => {
 const result = summarizeIssue({key:'CL-1',fields:{}}); assert.equal(result.linksAvailable, false); assert.equal(result.subtasksAvailable, false);
 assert.throws(() => summarizeIssue({fields:{}}));
});
