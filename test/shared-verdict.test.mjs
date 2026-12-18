import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verdictView} from '../src/release/verdict-view.js';
const receipt={verdict:'No test linked',reason:'Missing reviewed test',name:'Preserve total'};
test('shared criterion result retains reason, action and partial scanner coverage',async()=>{
  const result=await verdictView({},async()=>({criteria:[receipt]}),async()=>({notice:'partial',rows:[{status:'checked',warnings:[{}]}]}));
  assert.deepEqual(result.criteria,[{...receipt,nextAction:'Link a test',feature:'Saved Review Checklists',warningSummary:{checkedPRs:1,fileWarnings:1,incomplete:true}}]);
});
test('missing scanner access preserves verdict; no criteria avoids the external read',async()=>{
  assert.equal((await verdictView({},async()=>({criteria:[receipt]}),async()=>{throw Error();})).criteria[0].warningSummary,'unavailable');
  let scanned=false;
  const empty=await verdictView({},async()=>({status:'none',criteria:[]}),async()=>{scanned=true;});
  assert.deepEqual(empty,{status:'none',criteria:[]}); assert.equal(scanned,false);
});
test('Today and the Rovo/MCP action use the same verdict reader',()=>{
  const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.match(read('src/index.js'),/getTodayCriteria: async request => \{\s*const data\s*=\s*await readVerdicts\(request\)/);
  assert.match(read('src/rovo-action.js'),/await readVerdicts\(/);
  for(const module of ['rovo:mcp','rovo:agent'])assert.ok(read('manifest.yml').split(module+':')[1].split(/\n  [\w:]+:\n/)[0].includes('changelens-read-issue'));
});

test('the assistant/tool action preserves the exact Today criteria and fails closed when Jira denies access',async()=>{
  const {registerHooks}=await import('node:module');
  const issue={id:'12',key:'TEST-12',self:'https://site.atlassian.net/rest/api/3/issue/12',fields:{project:{id:'7'}}};
  let allowed=true, reads=0, readinessReads=0, readMode='automatic';
  const request={context:{extension:{project:{id:'7'},issue:{id:'12',key:'TEST-12'}}},payload:{}};
  const today=await verdictView(request,async()=>({status:'found',criteria:[receipt]}),async()=>({rows:[]}));
  const deps=Symbol.for('changelens.test.verdict');
  globalThis[deps]={
    aiProjectPolicy:async()=>({read:readMode}),
    getReleaseOutcomes:async()=>({rows:[],partial:false}),
    getReleaseReadiness:async(req,workflow,checklist,options)=>{
      readinessReads++;
      assert.equal(options.readOnly,true);
      assert.equal(req.context.extension.issue.key,issue.key);
      return {status:'blocked',reasons:['Set the release target.']};
    },
    loadWorkflow:async()=>({approvers:[]}),
    loadChecklist:async()=>null,
    readVerdicts:async req=>{reads++;assert.deepEqual(req.context.extension,request.context.extension);return today;},
    api:{asUser:()=>({requestJira:async()=>({status:allowed?200:403,ok:allowed,json:async()=>issue})})}
  };
  const hooks=registerHooks({resolve(spec,ctx,next){
    if(ctx.parentURL?.includes('/rovo-action.js')){
      const source=spec==='@forge/api'?"export const route=()=>'';export default globalThis[Symbol.for('changelens.test.verdict')].api":
        spec.endsWith('/read-verdicts.js')?"export const {readVerdicts,loadChecklist}=globalThis[Symbol.for('changelens.test.verdict')]":
        spec==='./release/forge.js'?"export const {getReleaseReadiness}=globalThis[Symbol.for('changelens.test.verdict')]":
        spec.endsWith('/workflow-forge.js')?"export const {loadWorkflow}=globalThis[Symbol.for('changelens.test.verdict')]":
        spec.endsWith('/ai-actions-forge.js')?"export const {aiProjectPolicy}=globalThis[Symbol.for('changelens.test.verdict')]":
        spec.endsWith('/outcomes-forge.js')?"export const {getReleaseOutcomes}=globalThis[Symbol.for('changelens.test.verdict')]":null;
      if(source)return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(source)};
    }
    return next(spec,ctx);
  }});
  try {
    const {issueContext}=await import('../src/rovo-action.js');
    const result=await issueContext({issueKey:issue.key},{accountId:'reviewer'});
    assert.deepEqual(result.criteria,today.criteria);
    assert.deepEqual(result.releaseBlockers[0],{
      area:'Release',detail:'Set the release target.',source:'https://site.atlassian.net/browse/TEST-12'
    });
    readMode='manual';
    assert.equal((await issueContext({issueKey:issue.key})).ok,false);
    readMode='automatic';
    allowed=false;
    assert.equal((await issueContext({issueKey:issue.key})).ok,false);
    assert.equal(reads,1);
    assert.equal(readinessReads,1);
  } finally {hooks.deregister();delete globalThis[deps];}
});
