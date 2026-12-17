import {createHash} from 'node:crypto';
import {kvs,WhereConditions} from '@forge/kvs';
import {classifyEdit,editSnapshot} from './edit-catalog.js';
export const editLabels={saveReview:'Review checklist or decision',addEvidenceReport:'Team evidence report',setConsumerMapping:'Consumer mapping',recordOperationalReview:'Operational review',saveReviewLink:'Review link',saveTeamAction:'Team action'};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function editKey(actor,issue,name){
 return 'cl-edit:'+hash([actor,String(issue),name]);
}
function prefix(context,scope){return 'cl-edit-v2:'+hash([context.accountId,context.extension.project.id,scope])+':';}
export async function captureEdit(name,context,result,id,payload={}){
 const edit=classifyEdit(name,context,payload,result);
 if(!edit)return;
 const snapshot=result[editSnapshot];
 const receiptName=snapshot?.key ? name+':'+snapshot.key : name;
 const key=prefix(context,edit.scope)+receiptName;
 const existing=snapshot && await kvs.get(key);
 const before=snapshot && hash(snapshot.before);
 const after=snapshot && hash(snapshot.after);
 if(snapshot && before===after)return;
 await kvs.set(key,{name:receiptName,label:edit.label,...(edit.value ? {value:edit.value} : {}),
   ...(snapshot ? {before:existing?.after===before ? existing.before : before,after} : {}),id,at:new Date().toISOString()});
}
export async function readEdits(context,scope){
 const results=[];
 let cursor;
 do {
   let query=kvs.query().where('key',WhereConditions.beginsWith(prefix(context,scope))).limit(50);
   if(cursor) query=query.cursor(cursor);
   const page=await query.getMany();
   results.push(...page.results.map(row=>row.value));
   cursor=page.nextCursor;
 } while(cursor);
 return results;
}
