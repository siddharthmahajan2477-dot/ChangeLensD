import test from 'node:test';
import assert from 'node:assert/strict';
import { mountCrm } from '../src/crm/ui.js';

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.attributes = {};
    this.value = '';
    this.hidden = false;
    this.disabled = false;
  }
  set textContent(text) { this.text = text; }
  get textContent() { return [this.text, ...this.children.map(node=>node.textContent)].filter(Boolean).join(' '); }
  get options() { return this.children; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  insertBefore(node, existing) { this.children.splice(this.children.indexOf(existing),0,node); }
  setAttribute(name,value) { this.attributes[name]=value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, listener) { this.listeners[name]=listener; }
  dispatch(name) { return this.listeners[name]?.({ currentTarget:this, preventDefault(){} }); }
  descendants() { return this.children.flatMap(child=>[child,...child.descendants()]); }
  querySelector(selector) { return this.descendants().find(node=>node.className===selector.slice(1)); }
  reportValidity() { return true; }
  scrollIntoView() {}
  focus() { this.focused=true; }
}
const document = {createElement:tag=>new Element(tag)};
const find = (panel,tag,label) => panel.descendants().find(node=>node.tag===tag && node.text===label);
const account = {id:'a1',name:'Example customer',owner:null,openFollowups:0};
const response = (values = {}) => ({status:'ok',enabled:true,revision:2,canManage:false,canEdit:false,accounts:[account],...values});
function fixture(surface, invoke) {
  return mountCrm({document,surface,invoke,openIssue:async()=>{},openProject:async()=>{}});
}
const tick = () => new Promise(resolve=>setImmediate(resolve));

test('CRM owner search selects a Jira user by name and saves their account ID', async t => {
  t.mock.method(globalThis, 'FormData', function StubFormData(form) {
    return form.descendants().filter(control => control.name).map(control => [control.name, control.value]);
  });
  const calls = [];
  const { panel, open } = fixture('project', (resolver, payload) => {
    calls.push({ resolver, payload });
    if (resolver === 'searchAssignees') return [{ accountId: 'jira-user-1', displayName: 'Example Owner' }];
    if (payload.action === 'createAccount') return { ...response({ canEdit: true }), status: 'saved' };
    return response({ canEdit: true });
  });
  await open();
  panel.descendants().find(node => node.type === 'search' && !node.name).value = 'Example';
  await find(panel, 'button', 'Search Jira owners').dispatch('click');
  const picker = panel.descendants().find(node => node.name === 'owner');
  assert.equal(picker.focused, true);
  assert.equal(picker.options.at(-1).textContent, 'Example Owner');
  picker.value = 'jira-user-1';
  panel.descendants().find(node => node.name === 'name').value = 'New account';
  panel.descendants().find(node => node.tag === 'form').dispatch('submit');
  await tick();
  assert.deepEqual(calls.find(call => call.payload.action === 'createAccount')?.payload,
    { action: 'createAccount', name: 'New account', owner: 'jira-user-1', revision: 2 });
});

test('CRM is opt-in visually, announces loading, and renders a project admin enable form', async () => {
  let finish;
  const pending = new Promise(resolve => { finish=resolve; });
  const {panel,open} = fixture('project', () => pending);
  assert.equal(panel.hidden,true);
  const ready = open();
  assert.equal(panel.attributes['aria-busy'],'true');
  assert.match(panel.textContent,/Loading CRM/);
  finish(response({enabled:false,canManage:true,accounts:[]}));
  await ready;
  assert.equal(panel.attributes['aria-busy'],undefined);
  assert.ok(find(panel,'button','Enable CRM'));
  assert.match(panel.textContent,/people who can browse this project/);
});

test('CRM in a read-only issue shows linked accounts and handles permission revocation', async () => {
  let permitted=true;
  const {panel,open} = fixture('issue', (_resolver,payload) => {
    if (payload.action==='account') return permitted
      ? response({account:{...account,contacts:[],activity:[],followups:[]},issues:[],incomplete:true})
      : {status:'forbidden',message:'Access changed'};
    return response({issue:{key:'CLTEST-3',accounts:[account]}});
  });
  await open();
  assert.match(panel.textContent,/Customer impact · CLTEST-3/);
  assert.equal(find(panel,'button','Link account to this change'),undefined);
  await find(panel,'button',account.name).dispatch('click');
  assert.match(panel.textContent,/Some linked issues are unavailable/);
  permitted=false;
  await find(panel,'button',account.name).dispatch('click');
  assert.match(panel.textContent,/Access changed/);
  assert.doesNotMatch(panel.textContent,/Example customer/);
});

test('issue link submits the current server revision, preserves a conflict, and refreshes on retry', async t => {
  t.mock.method(globalThis,'FormData',function StubFormData(form) {
    return form.descendants().filter(node=>node.name).map(node=>[node.name,node.value || node.children[0]?.value]);
  });
  let revision=2;
  let linked=[];
  const requests=[];
  const {panel,open} = fixture('issue', (_resolver,payload) => {
    requests.push(payload);
    if(payload.action==='linkIssue'){
      if(payload.revision!==revision) return {status:'conflict',message:'Refresh before editing'};
      linked=[account];revision++;
    }
    return response({revision,canEdit:true,issue:{key:'CLTEST-3',accounts:linked}});
  });
  await open();
  revision++;
  const form = panel.descendants().find(node=>node.tag==='form');
  form.dispatch('submit');
  await tick();
  assert.match(panel.textContent,/Refresh before editing/);
  assert.ok(panel.descendants().includes(form));
  await find(panel,'button','Refresh CRM').dispatch('click');
  panel.descendants().find(node=>node.tag==='form').dispatch('submit');
  await tick();
  assert.deepEqual(requests.findLast(payload=>payload.action==='linkIssue'),{action:'linkIssue',accountId:account.id,revision:3});
  assert.match(panel.textContent,/CRM changes saved/);
  assert.equal(find(panel,'button','Link account to this change'),undefined);
});
