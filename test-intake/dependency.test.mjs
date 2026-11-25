import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverLinkedCandidates } from '../src/dependencies/discovery.mjs';
const clock = () => new Date('2026-11-23T00:00:00.000Z');
const link = (key, direction, label) => ({ type: { name: 'Blocks', [direction]: label }, [`${direction}Issue`]: {key} });
const makeIssue = (key, links = []) => ({key, fields:{summary:`Change ${key}`,status:{name:'To Do'},assignee:{displayName:'Owner'},issuelinks:links}});
test('explores authorized links with direction, actual relationship and cycle protection', async () => {
  const issues = { 'DEMO-1':makeIssue('DEMO-1',[link('DEMO-2','outward','blocks')]),'DEMO-2':makeIssue('DEMO-2',[link('DEMO-1','inward','is blocked by'),link('DEMO-3','outward','blocks')]),'DEMO-3':makeIssue('DEMO-3') };
  const visited=[]; const r=await discoverLinkedCandidates({rootKey:'DEMO-1',clock,fetchIssue:async (key)=>{visited.push(key);return issues[key]}});
  assert.deepEqual(visited,['DEMO-1','DEMO-2','DEMO-3']);
  assert.equal(r.edges[0].relationship,'blocks'); assert.equal(r.edges[1].relationship,'is blocked by');
  assert.equal(r.scope.coverage,'partial'); assert.equal(r.checkedAt,'2026-11-23T00:00:00.000Z');
});
test('inaccessible related issue remains unavailable and never becomes unaffected', async () => {
 const r=await discoverLinkedCandidates({rootKey:'A-1',clock,fetchIssue:async(key)=>{ if(key==='A-1')return makeIssue(key,[link('B-2','outward','blocks')]);throw new Error('403'); }});
 assert.equal(r.scope.incomplete,true); assert.equal(r.nodes[1].status,'unavailable'); assert.ok(r.scope.reasons.includes('issue-unavailable'));
});
test('missing links and node limit are reported as incomplete', async () => {
 const root=makeIssue('A-1',[link('A-2','outward','relates to')]);
 const r=await discoverLinkedCandidates({rootKey:'A-1',clock,maxNodes:1,fetchIssue:async()=>root});
 assert.equal(r.nodes.length,1); assert.ok(r.scope.reasons.includes('node-limit'));
 const q=await discoverLinkedCandidates({rootKey:'A-1',clock,fetchIssue:async()=>({key:'A-1',fields:{summary:'X'}})});
 assert.ok(q.scope.reasons.includes('links-unavailable')); assert.equal(q.scope.incomplete,true);
});
test('root failure propagates, invalid keys and unsafe budgets reject', async () => {
 await assert.rejects(discoverLinkedCandidates({rootKey:'A-1',clock,fetchIssue:async()=>{throw new Error('403')}}),/403/);
 await assert.rejects(discoverLinkedCandidates({rootKey:'../../secret',fetchIssue:async()=>{}}),/valid Jira/);
 await assert.rejects(discoverLinkedCandidates({rootKey:'A-1',maxNodes:500,fetchIssue:async()=>{}}),/limits/);
});

test('high fan-out is bounded and flagged', async () => {
 const root=makeIssue('A-1',Array.from({length:205},(_,i)=>link(`B-${i+1}`,'outward','relates to')));
 const result=await discoverLinkedCandidates({rootKey:'A-1',clock,maxNodes:1,fetchIssue:async()=>root});
 assert.equal(result.edges.length,200); assert.ok(result.scope.reasons.includes('edge-limit'));
});
