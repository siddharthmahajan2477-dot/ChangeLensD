import {kvs,WhereConditions} from '@forge/kvs';
import {createHash} from 'node:crypto';
export async function invalidateReview(event){
 const key=event.issue?.key;
 if(!/^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(key||''))return;
 if(event.eventType==='avi:jira:updated:issue'){
   const material=new Set(['status','assignee','link','issuelinks','fix versions','fix version','components']);
   if(!event.changelog?.items?.some(i=>material.has(String(i.field).toLowerCase())))return;
 }else{
   if(event.comment?.visibility)return;
   const marker=event.comment?.body?.content?.[0]?.content?.[0]?.text||'';
   if(!/^\[ChangeLens (test report|review|checklist state|operational review) v\d+\]$/.test(marker))return;
 }
 if(!await kvs.get('cl-review-watch:'+key))return;
 // A replay addresses the same immutable row. An older delivery cannot undo a newer one.
 const eventTime=event.comment?.updated||event.comment?.created||event.issue?.fields?.updated||event.timestamp;
 const at=typeof eventTime==='number'?eventTime:Date.parse(eventTime);
 const digest=createHash('sha256').update(JSON.stringify([event.eventType,event.changelog?.id,event.changelog?.items,event.comment?.id,eventTime])).digest('hex');
 const reverse=String(9999999999999-(Number.isFinite(at)?at:0)).padStart(13,'0');
 await kvs.set('cl-review-event:'+key+':'+reverse+':'+digest,digest);
}
export async function evidenceGenerations(keys, { subscribe = true } = {}){
 const changes=[];
 for(const key of [...new Set(keys)].sort()){
   if(subscribe && !await kvs.get('cl-review-watch:'+key))await kvs.set('cl-review-watch:'+key,true);
   const page=await kvs.query().where('key',WhereConditions.beginsWith('cl-review-event:'+key+':')).limit(1).getMany();
   const token=page.results[0]?.value??await kvs.get('cl-review-generation:'+key);if(token)changes.push([key,token]);
 }
 return changes;
}
