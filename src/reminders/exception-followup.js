import {canAutomate} from '../config/automation-forge.js';
import {editSnapshot} from '../backend/edit-catalog.js';
import {updateExceptionSubscription} from '../backend/project-capacity.js';
import api,{route} from '@forge/api';
import {kvs,WhereConditions} from '@forge/kvs';
import {createHash} from 'node:crypto';
import {openExceptions} from '../evidence/operational-review.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
async function inspect(client,id){
 const issue=await client.requestJira(route`/rest/api/3/issue/${id}?fields=assignee,project`);if(!issue.ok)throw Error('Issue unavailable.');
 const data=await issue.json();
 const response=await client.requestJira(route`/rest/api/3/issue/${id}/comment?maxResults=100&orderBy=-created`);if(!response.ok)throw Error('Exception records unavailable.');
 return {owner:data.fields?.assignee?.accountId,project:String(data.fields?.project?.id),...openExceptions(await response.json())};
}
export async function exceptionSettings({context,payload}){
 const id=String(context.extension?.issue?.id||''),account=context.accountId;if(!/^\d+$/.test(id)||!account)throw Error('Open a Jira issue.');
 const key='cl-expiry-sub:'+id+':'+hash(account);
 const existing = await kvs.get(key);
 const previous = Boolean(existing);
 if (payload?.enabled === false && existing) {
   await updateExceptionSubscription(existing.project, key, null);
 }
 let info;
 try { info = await inspect(api.asUser(),id); }
 catch (error) {
   if (payload?.enabled !== false) throw error;
   return {enabled:false,rows:[],partial:true,[editSnapshot]:{key:id,before:previous,after:false}};
 }
 if(payload?.enabled===true){if(info.owner!==account)throw Error('Only the current issue assignee can subscribe.');await updateExceptionSubscription(info.project,key,{account,id,project:info.project});}
 const enabled=Boolean(await kvs.get(key));
 return {enabled,rows:info.rows,partial:info.partial,[editSnapshot]:{key:id,before:previous,after:enabled}};
}
export async function scanExceptions(){
 const cursor=await kvs.get('cl-expiry-cursor');let query=kvs.query().where('key',WhereConditions.beginsWith('cl-expiry-sub:')).limit(12);
 if(cursor)query=query.cursor(cursor);
 let page;try{page=await query.getMany();}catch{await kvs.delete('cl-expiry-cursor');return;}
 const today=new Date().toISOString().slice(0,10);
 for(const entry of page.results){
   const {account,id,project}=entry.value;
   try{
     if (!await canAutomate(project, 'exceptionFollowup')) continue;
     const client=api.asUser(account),info=await inspect(client,id);
     if(info.owner!==account||info.project!==project)continue;
     for(const item of info.rows.filter(r=>r.due<=today)){
       const key='cl-expiry-attempt:'+hash(JSON.stringify([project,id,item.reference,item.due]));
       if(!await kvs.get(entry.key))break;
       try{await kvs.set(key,{state:'attempted'},{keyPolicy:'FAIL_IF_EXISTS'});}catch{continue;}
       if (!await kvs.get(entry.key) || !await canAutomate(project, 'exceptionFollowup').catch(() => false)) {
         await kvs.delete(key);
         break;
       }
       const res=await client.requestJira(route`/rest/api/3/issue/${id}/notify`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subject:'ChangeLens exception review is due',textBody:'An exception on this issue needs review. Open ChangeLens to inspect it.',to:{users:[{accountId:account}]}})});
       if(res.status===429)await kvs.delete(key);
       else await kvs.set(key,{state:res.ok?'queued':'unconfirmed'});
     }
   }catch{/* Retain the subscription for the next authorized scan. */}
 }
 if(page.nextCursor)await kvs.set('cl-expiry-cursor',page.nextCursor);else await kvs.delete('cl-expiry-cursor');
}
