import test from 'node:test';
import assert from 'node:assert/strict';
import {projectBrief,issueBrief} from '../src/navigation/work-brief.js';
const report={rows:[],counts:{observed:2,completed:0,overdue:1},checklistCoverage:1,complete:false};
test('blocked work ranks before overdue items and partial coverage stays visible',()=>{
 const r=projectBrief({...report,rows:[{key:'A-1',done:false,overdue:true},{key:'A-2',done:false,readiness:'blocked',summary:'API'}]});
 assert.equal(r.key,'A-2');assert.match(r.coverage,/Partial/);
});
test('empty and unknown results avoid invented actions',()=>{
 assert.match(projectBrief({...report,counts:{observed:0,completed:0,overdue:0}}).next,/No visible/);
 assert.match(projectBrief({...report,counts:{...report.counts,unknownStatus:1}}).next,/unknown/);
});
test('issue recommends a specific failed check and handles unreadable evidence',()=>{
 const issue={key:'A-2',status:'Open',assignee:'Sam'};
 assert.match(issueBrief(issue,{status:'found',checks:[{name:'Contract test',status:'fail',reference:'CI'}]}).next,/Contract test/);
 assert.match(issueBrief(issue,null).coverage,/unavailable/);
 assert.equal(issueBrief({...issue,done:true},null).key,'A-2');
});
