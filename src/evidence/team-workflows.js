import {editSnapshot} from '../backend/edit-catalog.js';
import api,{route} from '@forge/api';
import {kvs,WhereConditions} from '@forge/kvs';
import {randomUUID} from 'node:crypto';
const id=v=>/^\d{1,20}$/.test(String(v||''));
const key=v=>/^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(v||'');
async function issue(ref){
 if(!id(ref)&&!key(ref))throw Error('Enter a valid Jira issue.');
 const r=await api.asUser().requestJira(route`/rest/api/3/issue/${ref}?fields=project,issuelinks,assignee,summary`);
 if(!r.ok)throw Error('Issue unavailable. Check Jira access.');
 return r.json();
}
async function writable(ref){
 const r=await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${ref}&permissions=EDIT_ISSUES`);
 if(!r.ok||!(await r.json()).permissions?.EDIT_ISSUES?.havePermission)throw Error('Jira edit permission is required.');
}
async function rows(prefix){const page=await kvs.query().where('key',WhereConditions.beginsWith(prefix)).limit(50).getMany();return {records:page.results.map(x=>x.value),partial:!!page.nextCursor};}
const contacts=root=>(root.fields.issuelinks||[]).map(l=>l.inwardIssue||l.outwardIssue).filter(Boolean);
export async function saveTeamAction({context,payload:p},loadRelease){
 const root=await issue(context.extension?.issue?.id);
 await writable(root.id);
 const at=new Date().toISOString(),actor=context.accountId;
 const text=typeof p.text==='string'?p.text.trim():'';
 if(!text||text.length>700)throw Error('Enter up to 700 characters.');
 if(p.kind==='question'){
   const consumer=contacts(root).find(c=>c.key===p.key);if(!consumer)throw Error('Choose a directly linked consumer issue.');
   const dest=await issue(consumer.key),owner=dest.fields.assignee?.accountId;
   if(!owner)throw Error('Assign an owner to the consumer issue first.');
   const record={kind:p.kind,id:randomUUID(),from:root.id,to:dest.id,owner,text,at,actor};
   await kvs.set('cl-ask:'+dest.id+':'+record.id,record);return {saved:true};
 }
 if(p.kind==='answer'){
   if(!/^[a-f0-9-]{36}$/.test(p.id))throw Error('Select an open question.');
   const rec=await kvs.get('cl-ask:'+root.id+':'+p.id);
   if(!rec||rec.owner!==actor||root.fields.assignee?.accountId!==actor)throw Error('Only the requested consumer owner can answer.');
   await issue(rec.from);
   await kvs.set('cl-answer:'+rec.id,{text,at,actor},{keyPolicy:'FAIL_IF_EXISTS'});return {saved:true};
 }
 if(p.kind==='blocker'){
   const blocker=await issue(p.key);
   if(blocker.id===root.id)throw Error('Choose a different blocker issue.');
   const key='cl-blocker:'+root.fields.project.id+':'+root.id+':'+blocker.id;
   const previous=await kvs.get(key);
   await kvs.set(key,{from:root.id,blocker:blocker.id,text,at,actor});
   return {saved:true,[editSnapshot]:{key:'blocker:'+blocker.id,before:previous?.text ?? null,after:text}};
 }
 if(p.kind==='journey'){
   const release=await loadRelease();const run=release.ci;
   if(!run?.link||!release.target?.commit)throw Error('Load a configured Bitbucket run for the release target first.');
   const step=text;
   await kvs.set('cl-journey:'+root.id+':'+randomUUID(),{step,commit:release.target.commit,runId:release.target.runId,stepId:release.target.stepId,at,actor});return {saved:true};
 }
 throw Error('Unknown action.');
}
export async function teamActionView({context,payload},loadRelease){
 if(payload.kind==='blocker'){
   const project=context.extension?.project?.id;if(!id(project))throw Error('Open a Jira project.');
   const page=await rows('cl-blocker:'+project+':'),groups=new Map();
   for(const rec of page.records){try{const [source,blocker]=await Promise.all([issue(rec.from),issue(rec.blocker)]);if(String(source.fields.project.id)!==String(project))continue;
     const item=groups.get(blocker.id)||{key:blocker.key,owner:blocker.fields.assignee?.displayName||'Unassigned',changes:[]};item.changes.push({key:source.key,text:rec.text});groups.set(blocker.id,item);
   }catch{/* Omit issues the viewer cannot read. */}}
   return {groups:[...groups.values()],partial:page.partial};
 }
 const root=await issue(context.extension?.issue?.id);
 if(payload.kind==='journey'){
   const page=await rows('cl-journey:'+root.id+':'),release=await loadRelease();
   return {rows:page.records.map(r=>{const same=release.target?.commit===r.commit&&release.target?.runId===r.runId&&Boolean(r.stepId)&&release.target?.stepId===r.stepId;return {...r,result:same?release.ci?.status||'unknown':'unknown',counts:same?release.ci?.counts:null,url:same?release.ci?.link:null};}),partial:page.partial};
 }
 const linked=contacts(root);const result=[],candidates=[];let partial=linked.length>8;
 for(const item of [root,...linked.slice(0,8)]){
   try{const consumer=item===root?root:await issue(item.key);
   if(item!==root)candidates.push({key:consumer.key,owner:consumer.fields.assignee?.displayName||'Unassigned'});
   const page=await rows('cl-ask:'+consumer.id+':');partial||=page.partial;
   for(const q of page.records){if(item!==root&&q.from!==root.id)continue;
     const provider=q.from===root.id?root:await issue(q.from);
     result.push({...q,provider:provider.key,consumer:consumer.key,canAnswer:q.to===root.id&&q.owner===context.accountId&&root.fields.assignee?.accountId===context.accountId,answer:await kvs.get('cl-answer:'+q.id)});
   }}catch{partial=true;}
 }return {questions:result,candidates,partial};
}
