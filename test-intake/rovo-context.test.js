import test from 'node:test';
import assert from 'node:assert/strict';
import { getIssueContext, summarizeIssue, validateIssueKey } from '../src/rovo/context-core.js';
const ok = (data) => ({ok:true,status:200,json:async()=>data});
test('issue key validation rejects malformed and injection-like input', () => {
  assert.equal(validateIssueKey(' cltest-3 '),'CLTEST-3');
  for (const bad of ['../../x','CL-0','CL-1?x','ABC-1/other','',null]) assert.throws(()=>validateIssueKey(bad));
});
test('uses supplied read adapter, returns only real visible Jira data and bounded links', async () => {
  let received;
  const result=await getIssueContext({issueKey:'cl-1'},async key => { received=key; return ok({key:'CL-1',fields:{summary:'Change',status:{name:'To Do'},assignee:null,issuelinks:Array.from({length:21},(_,i)=>({outwardIssue:{key:`CL-${i+2}`},type:{outward:'blocks'}})),subtasks:[]}}); });
  assert.equal(received,'CL-1'); assert.equal(result.ok,true); assert.equal(result.issue.summary,'Change');
  assert.equal(result.issue.owner,null); assert.equal(result.issue.dueDate,null); assert.equal(result.issue.links.length,20); assert.equal(result.issue.coverage.truncated,true);
});
test('denied and missing issues are indistinguishable; no fallback to elevated identity', async () => {
  for (const status of [401,403,404]) {
    let calls=0; const result=await getIssueContext({issueKey:'CL-2'},async()=>{calls++;return {ok:false,status}});
    assert.equal(calls,1); assert.equal(result.error,'unavailable'); assert.equal('issue' in result,false);
  }
});
test('network failures, invalid inputs and missing fields do not manufacture outcomes', async () => {
  let calls=0; const result=await getIssueContext({issueKey:'not valid'},async()=>{calls++});
  assert.equal(calls,0); assert.equal(result.error,'invalid_issue_key');
  assert.equal((await getIssueContext({issueKey:'CL-3'},async()=>{throw new Error('secret')})).error,'request_failed');
  const issue=summarizeIssue({key:'CL-3',fields:{}}); assert.equal(issue.status,null); assert.equal(issue.links,null); assert.equal(issue.coverage.truncated,false);
});
