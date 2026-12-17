import api,{route,getAppContext} from '@forge/api';
import {kvs} from '@forge/kvs';
import {randomBytes,createHash} from 'node:crypto';
const headers={'Content-Type':'application/json',Accept:'application/json'};
const hash=s=>createHash('sha256').update(s).digest('hex');
const configured=()=>process.env.CL_POSTMARK_SERVER_TOKEN && process.env.CL_MAIL_FROM && /^[^+@\s]+@[^@\s]+$/.test(process.env.CL_MAIL_REPLY_ADDRESS||'') && getAppContext().installationAri.installationId===process.env.CL_EMAIL_INSTALLATION_ID;
async function send(thread,text){
 if(!configured())throw Error('Configure Postmark outbound correspondence first.');
 const [mailbox,domain]=process.env.CL_MAIL_REPLY_ADDRESS.split('@');
 const response=await api.fetch('https://api.postmarkapp.com/email',{method:'POST',headers:{...headers,'X-Postmark-Server-Token':process.env.CL_POSTMARK_SERVER_TOKEN},body:JSON.stringify({From:process.env.CL_MAIL_FROM,To:thread.sender,ReplyTo:mailbox+'+cl-'+thread.token+'@'+domain,Subject:'['+thread.key+'] Change update',TextBody:text,Headers:[{Name:'Auto-Submitted',Value:'auto-generated'},...(thread.message?[{Name:'In-Reply-To',Value:thread.message},{Name:'References',Value:thread.message}]:[])]})});
 if(!response.ok||(await response.json()).ErrorCode!==0)throw Error('Postmark did not confirm acceptance. Check provider activity before retrying.');
}
export async function startCorrespondence(issue,mail){
 if(!configured()||!(mail.mailboxVerified||mail.codeChecked))return;
 if(!/^\d+$/.test(String(issue.id||'')))throw Error('Jira did not confirm a stable issue ID.');
 const thread={sender:mail.sender,token:randomBytes(24).toString('hex'),key:issue.key,id:String(issue.id),projectId:process.env.CL_EMAIL_PROJECT_ID,message:mail.originalMessage};
 await kvs.set('cl-thread:'+thread.id,thread,{keyPolicy:'FAIL_IF_EXISTS'});
 await kvs.set('cl-thread-token:'+thread.token,thread.id);
 await send(thread,'Your change was received as '+thread.key+'. Reply in this thread to add an update to the issue.');
}
export async function emailThreadStatus({context}){
 const id=String(context.extension?.issue?.id||'');
 if(!/^\d+$/.test(id))throw Error('Open a Jira issue.');
 const issue=await api.asUser().requestJira(route`/rest/api/3/issue/${id}?fields=project`);
 if(!issue.ok)throw Error('Issue unavailable.');
 const project=String((await issue.json()).fields?.project?.id);
 const thread=await kvs.get('cl-thread:'+id);
 return {linked:Boolean(thread&&thread.projectId===project&&project===process.env.CL_EMAIL_PROJECT_ID),configured:Boolean(configured())};
}
export async function publishReporterUpdate({context,payload}){
 const id=String(context.extension?.issue?.id||'');const text=payload?.text;
 if(!/^\d+$/.test(id)||typeof text!=='string'||!text.trim()||text.length>3000)throw Error('Open an issue and enter a customer-visible message.');
 const permission=await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${id}&permissions=EDIT_ISSUES`);
 if(!permission.ok||!(await permission.json()).permissions?.EDIT_ISSUES?.havePermission)throw Error('Jira edit permission is required.');
 const visible=await api.asUser().requestJira(route`/rest/api/3/issue/${id}?fields=project`);
 const thread=await kvs.get('cl-thread:'+id);
 if(!visible.ok||!thread||thread.projectId!==String((await visible.json()).fields?.project?.id)||thread.projectId!==process.env.CL_EMAIL_PROJECT_ID)throw Error('No verified email thread for this issue.');
 const attempt='cl-thread-send:'+hash(id+'\n'+text.trim());
 await kvs.set(attempt,{at:new Date().toISOString()},{keyPolicy:'FAIL_IF_EXISTS'});
 await send(thread,text.trim());return {accepted:true};
}
export async function receiveReply(mail){
 if(!/^cl-[a-f0-9]{48}$/.test(mail.mailboxHash)||!(mail.mailboxVerified||mail.codeChecked))return 'invalid';
 const id=await kvs.get('cl-thread-token:'+mail.mailboxHash.slice(3));const thread=id&&await kvs.get('cl-thread:'+id);
 if(!thread||thread.sender!==mail.sender||thread.projectId!==process.env.CL_EMAIL_PROJECT_ID)return 'unauthorized';
 const issue=await api.asApp().requestJira(route`/rest/api/3/issue/${id}?fields=project`);
 if(!issue.ok||String((await issue.json()).fields?.project?.id)!==thread.projectId)return 'unauthorized';
 const key='cl-thread-reply:'+hash(mail.messageId);
 try{await kvs.set(key,{state:'pending'},{keyPolicy:'FAIL_IF_EXISTS'});}catch{
   const previous=await kvs.get(key);if(previous?.state!=='saved')return 'unavailable';
   if(previous.commentId&&mail.text.includes('[CL-PROMISE-')){
     const {capturePromiseReply}=await import('../release/rehearsal-forge.js');
     await capturePromiseReply(id,mail.sender,mail.messageId,previous.commentId,mail.text);
   }
   return 'accepted';
 }
 const response=await api.asApp().requestJira(route`/rest/api/3/issue/${id}/comment`,{method:'POST',headers,body:JSON.stringify({body:{version:1,type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Email reply from verified intake sender'}]},{type:'paragraph',content:[{type:'text',text:mail.text.slice(0,12000)}]}]}})});
 if (response.status === 429) {
   await kvs.delete(key);
   return 'unavailable';
 }
 if(!response.ok)return 'unavailable';
 const comment=await response.json();
 if (!/^\d{1,20}$/.test(String(comment?.id ?? ''))) return 'unavailable';
 const saved={state:'saved',commentId:String(comment.id)};
 await kvs.set(key,saved);
 if(mail.text.includes('[CL-PROMISE-')){
   const {capturePromiseReply}=await import('../release/rehearsal-forge.js');
   await capturePromiseReply(id,mail.sender,mail.messageId,comment.id,mail.text);
 }
 return 'accepted';
}
