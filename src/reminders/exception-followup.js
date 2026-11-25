import {updateExceptionSubscription} from '../backend/project-capacity.js';
import api,{route} from '@forge/api';
import {kvs,WhereConditions} from '@forge/kvs';
import {createHash} from 'node:crypto';
import {recentOperationalReviews} from '../evidence/operational-review.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
export function openExceptions(data){
 const parsed=recentOperationalReviews(data),seen=new Set(),rows=[];
 for(const record of parsed.rows){
   const lines=record.text.split('\n');if(lines[0]!=='Temporary workaround or quarantine')continue;
   const value=label=>lines.find(l=>l.startsWith(label+': '))?.slice(label.length+2);
   const reference=value('Reference'),state=value('State'),due=value('Review date');
   if(!reference||seen.has(reference))continue;seen.add(reference);
   if(['Open','Extended'].includes(state)&&/^\d{4}-\d{2}-\d{2}$/.test(due||''))rows.push({reference,due});
 }
 return {rows,partial:parsed.partial};
}
async function inspect(client,id){
 const issue=await client.requestJira(route`/rest/api/3/issue/${id}?fields=assignee,project`);if(!issue.ok)throw Error('Issue unavailable.');
 const data=await issue.json();
 const response=await client.requestJira(route`/rest/api/3/issue/${id}/comment?maxResults=100&orderBy=-created`);if(!response.ok)throw Error('Exception records unavailable.');
 return {owner:data.fields?.assignee?.accountId,project:String(data.fields?.project?.id),...openExceptions(await response.json())};
}
export async function exceptionSettings({context,payload}){
 const id=String(context.extension?.issue?.id||''),account=context.accountId;if(!/^\d+$/.test(id)||!account)throw Error('Open a Jira issue.');
 const key='cl-expiry-sub:'+id+':'+hash(account);
 const info=await inspect(api.asUser(),id);
 if(payload?.enabled===true){if(info.owner!==account)throw Error('Only the current issue assignee can subscribe.');await updateExceptionSubscription(info.project,key,{account,id,project:info.project});}
 if(payload?.enabled===false)await updateExceptionSubscription(info.project,key,null);
 return {enabled:!!await kvs.get(key),rows:info.rows,partial:info.partial};
}
export async function scanExceptions(){
 const cursor=await kvs.get('cl-expiry-cursor');let query=kvs.query().where('key',WhereConditions.beginsWith('cl-expiry-sub:')).limit(12);
 if(cursor)query=query.cursor(cursor);
 let page;try{page=await query.getMany();}catch{await kvs.delete('cl-expiry-cursor');return;}
 const today=new Date().toISOString().slice(0,10);
 for(const entry of page.results){
   const {account,id,project}=entry.value;
   try{
     const client=api.asUser(account),info=await inspect(client,id);
     if(info.owner!==account||info.project!==project)continue;
     for(const item of info.rows.filter(r=>r.due<=today)){
       const key='cl-expiry-attempt:'+hash(JSON.stringify([project,id,item.reference,item.due]));
       if(!await kvs.get(entry.key))break;
       try{await kvs.set(key,{state:'attempted'},{keyPolicy:'FAIL_IF_EXISTS'});}catch{continue;}
       const res=await client.requestJira(route`/rest/api/3/issue/${id}/notify`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subject:'ChangeLens exception review is due',textBody:'An exception on this issue needs review. Open ChangeLens to inspect it.',to:{users:[{accountId:account}]}})});
       if(res.status===429)await kvs.delete(key);
       else await kvs.set(key,{state:res.ok?'queued':'unconfirmed'});
     }
   }catch{/* Retain the subscription for the next authorized scan. */}
 }
 if(page.nextCursor)await kvs.set('cl-expiry-cursor',page.nextCursor);else await kvs.delete('cl-expiry-cursor');
}
