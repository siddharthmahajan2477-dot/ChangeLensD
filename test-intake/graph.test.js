import test from 'node:test';
import assert from 'node:assert/strict';
import { issueAri, parseGraphResult, readLinkedPullRequests, LINKED_PR_QUERY } from '../src/graph/core.js';
const context={cloudId:'12345678-1234-1234-1234-123456789abc',extension:{issue:{key:'CLTEST-3'}}};
const issue={ok:true,json:async()=>({id:'10001'})};
const graph=(edges=[],hasNextPage=false)=>({data:{jiraWorkItemLinkedExternalPullRequests:{edges,pageInfo:{hasNextPage,endCursor:null}}}});
test('uses a context issue, authenticates Jira first, and constructs a site-scoped ARI', async () => {
  let reads=0, queries=0;
  const result=await readLinkedPullRequests(context,{readIssue:async key=>{reads++;assert.equal(key,'CLTEST-3');return issue},queryGraph:async(query,variables)=>{queries++;assert.equal(query,LINKED_PR_QUERY);assert.equal(variables.id,'ari:cloud:jira:12345678-1234-1234-1234-123456789abc:issue/10001');return graph()}});
  assert.equal(reads,1); assert.equal(queries,1); assert.equal(result.status,'ok'); assert.equal(result.requests.length,0); assert.match(result.note,/does not prove/);
});
test('unauthorized issue and invalid context fail without a graph call', async () => {
  let calls=0; const deps={readIssue:async()=>({ok:false}),queryGraph:async()=>{calls++}};
  assert.equal((await readLinkedPullRequests(context,deps)).status,'unavailable'); assert.equal(calls,0);
  assert.equal((await readLinkedPullRequests({extension:{issue:{key:'../x'}}},deps)).status,'unavailable');
  assert.throws(()=>issueAri('invalid','1')); assert.throws(()=>issueAri(context.cloudId,'1/../other'));
});
test('Graph errors, partial response and null records are not mistaken for complete coverage', () => {
  assert.equal(parseGraphResult({errors:[{message:'denied'}],data:graph().data}).status,'unavailable');
  assert.equal(parseGraphResult({data:{}}).status,'unavailable');
  const result=parseGraphResult(graph([{node:null},{node:{__typename:'ExternalPullRequest',id:'pr',displayName:'Review',status:'OPEN',url:'javascript:alert(1)'}}],true));
  assert.equal(result.status,'ok'); assert.equal(result.omitted,1); assert.equal(result.requests[0].url,null); assert.equal(result.hasMore,true);
});
test('Graph error categories are actionable without exposing server messages', () => {
  const denied = parseGraphResult({ errors: [{ message: 'private detail', extensions: { code: 'FORBIDDEN' } }] });
  assert.match(denied.message, /denied access/);
  assert.doesNotMatch(denied.message, /private detail/);
  const invalid = parseGraphResult({ errors: [{ extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } }] });
  assert.match(invalid.message, /validate/);
});

test('Graph rejects a changed issue identity and bounds duplicate records', async () => {
  let queries = 0;
  const stale = {...context,extension:{issue:{key:'CLTEST-3',id:'10002'}}};
  const result = await readLinkedPullRequests(stale,{readIssue:async()=>issue,queryGraph:async()=>{queries++;return graph();}});
  assert.equal(result.status,'unavailable');
  assert.equal(queries,0);
  const edge = {node:{__typename:'ExternalPullRequest',id:'pr',url:'https://bitbucket.org/team/repo/pull-requests/1'}};
  const parsed = parseGraphResult(graph(Array(28).fill(edge)));
  assert.equal(parsed.requests.length,1);
  assert.equal(parsed.omitted,27);
});
