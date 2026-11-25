import test from 'node:test';
import assert from 'node:assert/strict';
import { changeCrm, emptyCrm, crmOverview, limits, CrmRuleError } from '../src/crm/core.js';
import { crmResolve } from '../src/crm/service.js';
import { crmStore } from '../src/crm/store.js';

const id = n => `10000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const at = '2026-11-24T07:00:00.000Z';
const project = { admin: true, edit: true, projectId: '12', actor: 'test-user' };
const viewer = { ...project, admin: false, edit: false };
const issue = { id: '97', key: 'CLTEST-3', status: 'To Do', summary: 'Test change' };
const update = (state, action, values = {}, access = project, facts = {}) =>
  changeCrm(state, { action, revision: state.revision, ...values }, access, { id: id(state.revision + 1), now: at, ...facts });
const enable = () => update(emptyCrm(), 'configure', { enabled: true, confirmAudience: true });
const withAccount = () => update(enable(), 'createAccount', { name: 'Test account' });
const throwsState = (fn, status) => assert.throws(fn, error => error instanceof CrmRuleError && error.status === status);

test('CRM storage serializes concurrent saves and recovers an interrupted save after expiry', async () => {
  const values = new Map();
  let failWrite = true;
  const store = crmStore({
    get: async key => values.get(key),
    set: async (key, value, options) => {
      if (options?.keyPolicy === 'FAIL_IF_EXISTS' && values.has(key)) throw new Error('Existing key');
      if (failWrite && key === 'cl-crm:12') throw new Error('Interrupted write');
      values.set(key, value);
    }
  });
  const next = enable();
  await assert.rejects(store.save('12', 0, next), { status: 'unavailable' });
  assert.equal((await store.load('12')).revision, 0);
  failWrite = false;
  await assert.rejects(store.save('12', 0, next), { status: 'unavailable' });
  values.delete('cl-crm:12:revision:0'); // Simulate expiry in Forge storage.
  const results = await Promise.allSettled([store.save('12', 0, next), store.save('12', 0, { ...next, enabled: false })]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.deepEqual(await store.load('12'), next);
  assert.equal((await store.load('13')).revision, 0);
  values.delete('cl-crm:12:revision:0');
  await assert.rejects(store.save('12', 0, next), { status: 'conflict' });
});

test('CRM is off by default, requires administrative opt-in, and hides stored records when disabled', () => {
  assert.deepEqual(crmOverview(emptyCrm(),viewer).accounts, []);
  throwsState(() => update(emptyCrm(),'configure',{enabled:true,confirmAudience:true},viewer),'forbidden');
  throwsState(() => update(emptyCrm(),'configure',{enabled:true}),'invalid');
  throwsState(() => update(emptyCrm(),'createAccount',{name:'hidden'}),'disabled');
  const paused = update(withAccount(),'configure',{enabled:false});
  assert.equal(paused.accounts.length,1);
  assert.equal(crmOverview(paused,project).canEdit,false);
  assert.deepEqual(crmOverview(paused,project).accounts,[]);
  assert.equal(update(paused,'configure',{enabled:true,confirmAudience:true}).accounts[0].name,'Test account');
});

test('account creation, owner changes and duplicate/length limits preserve the prior state', () => {
  const state = withAccount();
  const accountId = state.accounts[0].id;
  throwsState(() => update(state,'createAccount',{name:'TEST ACCOUNT',accountId}),'invalid');
  throwsState(() => update(state,'updateAccount',{accountId,name:'x'.repeat(101)}),'invalid');
  throwsState(() => update(state,'updateAccount',{accountId,name:'Blocked'},viewer),'forbidden');
  const owner = { accountId:'account-9',displayName:'QA owner' };
  const next = update(state,'updateAccount',{accountId,name:'Updated account'},project,{owner});
  assert.equal(next.accounts[0].name,'Updated account');
  assert.deepEqual(next.accounts[0].owner,owner);
  assert.equal(state.accounts[0].owner,null);
});

test('contacts, activity, follow-up completion and authorized deletion have bounded inputs', () => {
  let state = withAccount();
  const accountId = state.accounts[0].id;
  throwsState(() => update(state,'addContact',{accountId,name:'Test',email:'broken@example'}),'invalid');
  state = update(state,'addContact',{accountId,name:'Test contact',role:'Reviewer',email:'example@sample.invalid'});
  throwsState(() => update(state,'addContact',{accountId,name:'Dup',email:'EXAMPLE@sample.invalid'}),'invalid');
  state = update(state,'addNote',{accountId,text:'Line one\nLine two'});
  assert.equal(state.accounts[0].activity[0].at,at);
  throwsState(() => update(state,'addNote',{accountId,text:'\u0000not allowed'}),'invalid');
  throwsState(() => update(state,'addFollowup',{accountId,title:'Invalid',due:'2026-02-30'}),'invalid');
  state = update(state,'addFollowup',{accountId,title:'Review deployment',due:'2026-12-03'});
  const recordId = state.accounts[0].followups[0].id;
  assert.equal(crmOverview(state,project).accounts[0].openFollowups,1);
  state = update(state,'toggleFollowup',{accountId,recordId,completed:true});
  assert.equal(state.accounts[0].followups[0].completedAt,at);
  state = update(state,'toggleFollowup',{accountId,recordId,completed:false});
  assert.equal(state.accounts[0].followups[0].completedAt,null);
  state = update(state,'removeFollowup',{accountId,recordId});
  state = update(state,'removeContact',{accountId,recordId:state.accounts[0].contacts[0].id});
  state = update(state,'removeNote',{accountId,recordId:state.accounts[0].activity[0].id});
  assert.deepEqual([state.accounts[0].contacts,state.accounts[0].activity,state.accounts[0].followups],[[],[],[]]);
  throwsState(() => update(state,'deleteAccount',{accountId,confirm:true},{...project,admin:false}),'forbidden');
  assert.equal(update(state,'deleteAccount',{accountId,confirm:true}).accounts.length,0);
});

test('links are idempotent by Jira issue ID and issue-panel mutations are narrowly scoped', () => {
  let state = withAccount();
  const accountId = state.accounts[0].id;
  const issueAccess = {...project,issue};
  throwsState(() => update(state,'addNote',{accountId,text:'Out of scope'},issueAccess),'forbidden');
  throwsState(() => update(state,'linkIssue',{accountId},issueAccess,{linkedIssue:{...issue,id:'98'}}),'forbidden');
  state = update(state,'linkIssue',{accountId},issueAccess,{linkedIssue:issue});
  state = update(state,'linkIssue',{accountId},issueAccess,{linkedIssue:{...issue,key:'CLTEST-8'}});
  assert.equal(state.accounts[0].links.length,1);
  assert.equal(crmOverview(state,issueAccess).issue.accounts.length,1);
  assert.equal(crmOverview(state,{...issueAccess,issue:{...issue,id:'98'}}).issue.accounts.length,0);
  state = update(state,'unlinkIssue',{accountId},issueAccess,{linkedIssue:issue});
  assert.equal(state.accounts[0].links.length,0);
});

test('capacity and stale revisions are rejected without mutating the source', () => {
  const state = withAccount();
  const accountId = state.accounts[0].id;
  state.accounts[0].activity = Array.from({length:limits.activity}, (_,i)=>({id:id(i),text:'Note'}));
  throwsState(()=>update(state,'addNote',{accountId,text:'At capacity'}),'invalid');
  throwsState(()=>update(state,'addNote',{accountId,text:'Old copy',revision:0}),'conflict');
  assert.equal(state.accounts[0].activity.length,limits.activity);
});

function fixture(state, overrides={}) {
  let value = structuredClone(state);
  let requests = 0;
  const adapters = {
    access: async context => context,
    load: async () => structuredClone(value),
    save: async (_project, previous, next) => {
      if (previous !== value.revision) throw new CrmRuleError('Concurrent save', 'conflict');
      value = structuredClone(next);
    },
    id: () => id(++requests+5000), now: () => at,
    issue: async () => issue, ensureIssueEdit: async () => {}, owner: async () => null, ...overrides
  };
  return { execute: (context,payload)=>crmResolve({context,payload},adapters), current:()=>value };
}

test('resolver protects denied projects and issue details, and omits unavailable linked issue identities', async () => {
  const prior = withAccount();
  const accountId = prior.accounts[0].id;
  const state = update(prior,'linkIssue',{accountId},project,{linkedIssue:issue});
  const adapters = fixture(state,{issue:async()=>{throw Error('hidden issue detail');}});
  const result = await adapters.execute(project,{action:'account',accountId});
  assert.equal(result.status,'ok');
  assert.equal(result.incomplete,true);
  assert.deepEqual(result.issues,[]);
  assert.equal(result.account.links,undefined);
  assert.doesNotMatch(JSON.stringify(result),/CLTEST-3|hidden issue detail/);
  const otherIssue = await adapters.execute({...project,issue:{id:'42',key:'CLTEST-42'}},{action:'account',accountId});
  assert.equal(otherIssue.status,'missing');
  const denied = fixture(state,{access:async()=>{throw new CrmRuleError('Access not available','forbidden');}});
  assert.deepEqual(await denied.execute(viewer,{action:'overview'}),{status:'forbidden',message:'Access not available'});
});

test('resolver verifies project identity and edit permission before linking and ignores issue-panel payload identity', async () => {
  const state = withAccount();
  const accountId = state.accounts[0].id;
  const blocked = fixture(state,{ensureIssueEdit:async()=>{throw new CrmRuleError('Cannot edit issue','forbidden');}});
  const action = {action:'linkIssue',accountId,issueKey:issue.key,revision:state.revision};
  assert.equal((await blocked.execute(project,action)).status,'forbidden');
  assert.equal((await blocked.execute({...project,issue},{...action,issueKey:'OTHER-5'})).status,'saved');
  assert.equal(blocked.current().accounts[0].links[0].issueId,issue.id);
});

test('racing mutations yield one saved value and a conflict', async () => {
  const current = enable();
  const {execute} = fixture(current);
  const base = {action:'createAccount',revision:current.revision};
  const response = await Promise.all([execute(project,{...base,name:'One'}),execute(project,{...base,name:'Two'})]);
  assert.deepEqual(response.map(item=>item.status).sort(),['conflict','saved']);
});
