import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupExistingIssue,parseIssueKey } from '../src/intake/existing-issue.js';
const context = { issueKey:'cltest-3',projectId:'123' };
const ok = data => ({ok:true,status:200,json:async()=>data});
const issue = {key:'CLTEST-3',fields:{project:{id:'123'},summary:'Provider update',status:{name:'To Do'},assignee:{displayName:'Owner'},attachment:[{filename:'doc'}],created:'2026-11-23T00:00:00Z'}};
test('existing issue is found using trusted project and actual Jira fields, without creating one',async()=>{
 let calls=0; const result=await lookupExistingIssue(context,{requestIssue:async key=>{calls++;assert.equal(key,'CLTEST-3');return ok(issue)}});
 assert.equal(calls,1);assert.equal(result.status,'found');assert.equal(result.issue.attachmentCount,1);assert.match(result.source,/origin not verified/);assert.match(result.note,/No new Jira/);
});
test('invalid issue key and project context never call Jira',async()=>{
 let calls=0;const adapter={requestIssue:async()=>{calls++}};
 assert.equal((await lookupExistingIssue({issueKey:'../x',projectId:'123'},adapter)).status,'invalid');
 assert.equal((await lookupExistingIssue({issueKey:'CL-1',projectId:'../../x'},adapter)).status,'unavailable');assert.equal(calls,0);
 for (const key of ['CL-0','../x','CL-1?x',null]) assert.throws(()=>parseIssueKey(key));
});
test('inaccessible or cross-project items fail closed without exposing data',async()=>{
 for(const status of [401,403,404]) {const r=await lookupExistingIssue(context,{requestIssue:async()=>({ok:false,status})});assert.equal(r.status,'unavailable');assert.equal('issue' in r,false);}
 const cross=await lookupExistingIssue(context,{requestIssue:async()=>ok({...issue,fields:{...issue.fields,project:{id:'456'}}})});assert.equal(cross.status,'unavailable');assert.equal('issue' in cross,false);
});
test('missing attachment information is unknown rather than zero',async()=>{
 const r=await lookupExistingIssue(context,{requestIssue:async()=>ok({...issue,fields:{...issue.fields,attachment:undefined}})});assert.equal(r.issue.attachmentCount,null);
});
test('authorization exceptions propagate to Forge and no fabricated issue appears',async()=>{
 await assert.rejects(lookupExistingIssue(context,{requestIssue:async()=>{throw Error('authorization required')}}),/authorization required/);
});
