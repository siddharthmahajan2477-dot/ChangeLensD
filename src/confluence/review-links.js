import {editSnapshot} from '../backend/edit-catalog.js';
import api,{route} from '@forge/api';
import {kvs,WhereConditions} from '@forge/kvs';
import {randomUUID} from 'node:crypto';
import {getConfluencePage} from './forge-adapter.js';
async function prefix(context){
 const id=String(context?.extension?.issue?.id??'');
 if(!/^\d+$/.test(id))throw Error('Open this tool on a Jira issue.');
 const response=await api.asUser().requestJira(route`/rest/api/3/issue/${id}?fields=project`);
 if(!response.ok||String((await response.json()).id)!==id)throw Error('Jira issue unavailable.');
 return 'cl-review-link:'+id+':';
}
export async function saveReviewLink({context,payload}){
 const key=await prefix(context);
 const issueId=String(context.extension.issue.id);
 const permission=await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${issueId}&permissions=EDIT_ISSUES`);
 if(!permission.ok||!(await permission.json()).permissions?.EDIT_ISSUES?.havePermission)throw Error('Jira edit permission is required.');
 if(payload.kind==='review'){
   if(!/^[a-f0-9-]{36}$/.test(payload.id)||!['Reviewed','Needs follow-up'].includes(payload.outcome))throw Error('Choose a decision and outcome.');
   const record=await kvs.get(key+payload.id);
   if(record?.kind!=='board')throw Error('Decision unavailable.');
   await kvs.set('cl-board-review:'+issueId+':'+payload.id,{actor:context.accountId,at:new Date().toISOString(),outcome:payload.outcome},{keyPolicy:'FAIL_IF_EXISTS'});
   return {saved:true};
 }
 if(payload.kind==='board'){
   const url=new URL(payload.url);const path=url.pathname;
   if(url.protocol!=='https:'||!/^\/wiki\/spaces\/[A-Za-z0-9_~%-]+\/whiteboards\/\d+(?:\/[^?#]*)?$/.test(path))throw Error('Use a Confluence whiteboard link.');
   const site=await api.asUser().requestJira(route`/rest/api/3/serverInfo`);
   if(!site.ok||url.origin!==new URL((await site.json()).baseUrl).origin)throw Error('Use a whiteboard on this Jira site.');
   const {summary,owner}=payload;
   if(typeof summary!=='string'||!summary.trim()||summary.length>700||typeof owner!=='string'||!owner.trim()||owner.length>150)throw Error('Enter the decision and owner.');
   const id=randomUUID();await kvs.set(key+id,{kind:'board',id,path,summary:summary.trim(),owner:owner.trim(),at:new Date().toISOString()});
 }else if(payload.kind==='page'){
   const page=await getConfluencePage({payload:{pageId:payload.pageId}});
   if(page.status!=='available'||!page.page.version)throw Error('Could not verify this page version.');
   const reference='page:'+page.page.id+':'+page.page.version;
   const previous=await kvs.get(key+reference);
   await kvs.set(key+reference,{kind:'page',pageId:page.page.id,version:page.page.version,at:new Date().toISOString()});
   return {saved:true,[editSnapshot]:{key:reference,before:Boolean(previous),after:true}};
 }else throw Error('Unknown source.');
 return {saved:true};
}
export async function listReviewLinks({context,payload}){
 const key=await prefix(context);
 const page=await kvs.query().where('key',WhereConditions.beginsWith(key)).limit(50).getMany();
 const records=page.results.map(r=>r.value).filter(r=>r.kind===payload.kind);
 const rows=[];
 for(const record of records){
   if(record.kind==='board'){rows.push({...record,review:record.id?await kvs.get('cl-board-review:'+context.extension.issue.id+':'+record.id):null});continue;}
   const live=await getConfluencePage({payload:{pageId:record.pageId}});
   rows.push({pageId:record.pageId,reviewed:record.version,current:live.page?.version??null,title:live.page?.title??'Page unavailable',at:record.at});
 }
 return {rows,partial:Boolean(page.nextCursor)};
}