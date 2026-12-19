import {requestEvidenceNotice} from '../backend/evidence-notices.js';
import api,{route,getAppContext} from '@forge/api';
import {kvs,WhereConditions} from '@forge/kvs';
import {createHash} from 'node:crypto';
import {criterionReceipt} from './criterion-receipt.js';
import {currentProofTarget,getReleasePolicy} from './forge.js';
import {verifyEvidence} from './signed-evidence.js';
import {assessRun,rehearsals,followupName} from './rehearsals.js';
import {crmStore} from '../crm/store.js';
import {jiraCrm} from '../crm/forge.js';
import {getReleaseOutcomes} from './outcomes-forge.js';
import {publishReporterUpdate} from '../mail-intake/correspondence.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
async function scope(context,edit){
 const id=String(context.extension?.issue?.id||'');
 if(!/^\d+$/.test(id))throw Error('Choose a Jira issue first.');
 const r=await api.asUser().requestJira(route`/rest/api/3/issue/${id}?fields=project,status`);
 if(!r.ok)throw Error('Issue unavailable. Check Jira access.');
 const issue=await r.json();
 if(String(issue.fields.project.id)!==String(context.extension?.project?.id))throw Error('Project context changed.');
 if(edit){
   const p=await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${id}&permissions=EDIT_ISSUES`);
   if(!p.ok||!(await p.json()).permissions?.EDIT_ISSUES?.havePermission)throw Error('Jira edit permission required.');
 }
 return issue;
}
async function list(prefix){
 const page=await kvs.query().where('key',WhereConditions.beginsWith(prefix)).limit(30).getMany();
 return {rows:page.results.map(x=>x.value),partial:!!page.nextCursor};
}
export async function todayCriteria({context,payload}, loadChecklist) {
 const project = String(context.extension.project.id);
 const issueRef = context.extension.issue?.id || payload.issueKey;
 if (typeof issueRef !== 'string' || !/^(?:[0-9]+|[A-Z][A-Z0-9_]*-[1-9][0-9]*)$/.test(issueRef)) throw Error('Choose a Jira issue.');
 const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueRef}?fields=project`);
 if (!response.ok) throw Error('Issue unavailable.');
 const issue = await response.json();
 if (String(issue.fields.project.id) !== project) throw Error('Choose an issue from this project.');
 const checklist = await loadChecklist(issue.key);
 if (checklist.status !== 'found') return {issueKey:issue.key,status:checklist.status,criteria:[]};
 const [release,history] = await Promise.all([currentProofTarget(project,issue.id),list('cl-rehearsal:'+issue.id+':incident:')]);
 const criteria = checklist.checks.map((check,index) => {
   const { proof, ...verdict } = criterionReceipt({...check,id:String(index+1)},checklist,release,history,{includeProof:true});
   return { name:check.name, ...verdict, ...(proof?.at ? { proofAt:proof.at } : {}) };
 });
 return {issueKey:issue.key,status:'found',commit:release?.target?.commit,runId:release?.target?.runId,maxAgeHours:release?.maxAgeHours,criteria};
}

export async function rehearsal(request){
 const {context,payload:p}=request;
 const issue=await scope(context,p.action!=='read');
 if(p.feature===followupName)return followup(request,issue);
 const spec=Object.hasOwn(rehearsals,p.feature)&&rehearsals[p.feature];
 if(!spec)throw Error('Unknown rehearsal.');
 const prefix='cl-rehearsal:'+issue.id+':'+spec.id+':';
 if(p.action==='read')return list(prefix);
 if(p.action!=='import')throw Error('Unknown action.');
 const {policy}=await getReleasePolicy({context});
 if(policy?.provider === 'github') throw Error('Signed rehearsal imports require a Bitbucket release policy.');
 if(!policy?.buildKey)throw Error('Configure the project build signing public key first.');
 const token=String(p.token||'').trim(),record=verifyEvidence(token,policy.buildKey);
 if(record.installationId!==getAppContext().installationAri.installationId||record.projectId!==String(issue.fields.project.id)||record.issueKey!==issue.key||record.repoUuid!==policy.repoUuid)throw Error('Report belongs to another release context.');
 const url=new URL(record.source);
 const base='/'+policy.workspace+'/'+policy.repository+'/pipelines/results/';
 if(url.origin!=='https://bitbucket.org'||url.username||url.password||!url.pathname.startsWith(base)||!/^\d+\/?$/.test(url.pathname.slice(base.length))||url.search||url.hash)throw Error('Use the exact configured Bitbucket pipeline URL.');
 const at=Date.parse(record.at);if(!Number.isFinite(at)||at>Date.now()+60000)throw Error('Invalid evidence time.');
 const result=assessRun(p.feature,record);
 const value={at:record.at,reference:record.reference,source:url.href,suite:record.suite,steps:record.steps,result};
 if (spec.id === 'incident' && record.protocol === 'incident-assertion-v1') value.protocol = record.protocol;
 if (value.protocol && record.binding) {
   const {snapshotId, checkId, runId} = record.binding;
   if (typeof snapshotId !== 'string' || !/^[1-9][0-9]{0,19}$/.test(snapshotId)
       || typeof checkId !== 'string' || !/^(?:[1-9]|1[0-9]|20)$/.test(checkId)
       || typeof runId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(runId)) throw Error('Invalid criterion binding.');
   value.binding = {snapshotId, checkId, runId};
   value.repoUuid = record.repoUuid;
   value.signer = hash(policy.buildKey);
   value.evidenceBinding = {
     issueKey: issue.key, candidateSha: record.steps?.[2]?.commits?.[0] ?? null,
     checklistSnapshotId: snapshotId, criterionId: checkId, suiteDigest: record.suite, runId,
     importedAt: new Date().toISOString(), bindingVersion: 1, invalidatedBy: null
   };
 }
 const key = prefix+String(9999999999999-at).padStart(13,'0')+':'+hash(token);
 if (!value.evidenceBinding) {
   await kvs.set(key, value);
 } else {
   try { await kvs.set(key, value, {keyPolicy:'FAIL_IF_EXISTS'}); }
   catch (error) { if (!await kvs.get(key)) throw error; }
 }
 return {saved:true};
}

const watchKey=(id,account)=>'cl-promise-watch:'+id+':'+account;
export async function notifyPromiseOwners(issueId,project,event){
 if(event.kind!=='deployment'||event.state!=='deployed')return;
 const crm=await crmStore(kvs).load(project);
 if(!crm.enabled)return;
 for(const account of crm.accounts.filter(a=>a.links.some(l=>l.issueId===String(issueId)))){
   const watch=await kvs.get(watchKey(issueId,account.id)),owner=account.owner?.accountId;
   if(!watch||watch.owner!==owner||Date.parse(event.at)<Date.parse(watch.at))continue;
   const key='cl-promise-notify:'+hash(JSON.stringify([issueId,account.id,event.deploymentId,event.approval]));
   try{await kvs.set(key,{state:'attempted'},{keyPolicy:'FAIL_IF_EXISTS'});}catch(e){if(await kvs.get(key))continue;throw e;}
   const res=await api.asApp().requestJira(route`/rest/api/3/issue/${issueId}/notify`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subject:'ChangeLens customer follow-up',textBody:'A verified deployment is ready for customer follow-up. Open the Jira issue to review it.',to:{users:[{accountId:owner}]}})});
   if(res.status===429){await kvs.delete(key);throw Error('Notification rate limited.');}
   await kvs.set(key,{state:res.ok?'queued':'unconfirmed'});
 }
}
async function followup(request,issue){
 const {context,payload:p}=request,project=String(issue.fields.project.id);
 const overview=await jiraCrm({context,payload:{action:'overview'}});
 if(overview.status!=='ok'||!overview.enabled)throw Error('Enable project CRM and link a customer account first.');
 const accounts=overview.issue?.accounts||[];
 const events=await getReleaseOutcomes({context});
 const deployments=events.rows.filter(e=>e.kind==='deployment'&&e.state==='deployed'&&!events.rows.some(r=>r.kind==='deployment'&&r.state==='rolled-back'&&r.deploymentId===e.deploymentId&&r.approval===e.approval));
 const prefix='cl-promise-reply:'+issue.id+':';
 const replies=await list(prefix);
 if(p.action==='read')return {accounts,deployments:deployments.map(e=>({id:e.eventId,at:e.at,artifact:e.subject.artifact})),replies:replies.rows.filter(r=>accounts.some(a=>a.id===r.accountId)),partial:events.partial||replies.partial};
 if(!accounts.some(a=>a.id===p.accountId))throw Error('Select a customer linked to this issue.');
 const detail=await jiraCrm({context,payload:{action:'account',accountId:p.accountId}});
 if(detail.account?.owner?.accountId!==context.accountId)throw Error('The linked CRM account owner must review this action.');
 if(p.action==='watch'){
   await kvs.set(watchKey(issue.id,p.accountId),{owner:context.accountId,at:new Date().toISOString()});return {saved:true};
 }
 if(p.action!=='publish'||!deployments.some(e=>e.eventId===p.eventId)||events.partial){
   const requested=p.action==='publish' && await requestEvidenceNotice(issue,'fixed',[context.accountId],[context.accountId,p.accountId,p.eventId ?? null]).catch(()=>false);
   if(requested) return {blocked:true,notification:'Requested'};
   throw Error('Choose a verified deployment with complete accessible history.');
 }
 const thread=await kvs.get('cl-thread:'+issue.id);
 if(!thread||!detail.account.contacts.some(c=>c.email?.toLowerCase()===thread.sender))throw Error('The verified email reporter must match a contact on this account.');
 if(typeof p.text!=='string'||!p.text.trim()||p.text.length>2700)throw Error('Enter an update of up to 2700 characters.');
 const tag=hash(JSON.stringify([issue.id,p.accountId,p.eventId,p.text])).slice(0,32);
 const result=await publishReporterUpdate({context,payload:{text:p.text.trim()+'\n\nKeep [CL-PROMISE-'+tag+'] in your reply to record the outcome.'}});
 await kvs.set('cl-promise-published:'+issue.id+':'+tag,{accountId:p.accountId,eventId:p.eventId,sender:thread.sender,at:new Date().toISOString()});
 return result;
}
export async function capturePromiseReply(id,sender,messageId,commentId,text){
 const tags=[...new Set(Array.from(text.matchAll(/\[CL-PROMISE-([a-f0-9]{32})\]/g),m=>m[1]))];
 if(tags.length!==1)return;
 const published=await kvs.get('cl-promise-published:'+id+':'+tags[0]);
 if(!published||published.sender!==sender||!/^\d+$/.test(String(commentId)))return;
 await kvs.set('cl-promise-reply:'+id+':'+hash(messageId),{accountId:published.accountId,eventId:published.eventId,commentId:String(commentId),at:new Date().toISOString()});
}
