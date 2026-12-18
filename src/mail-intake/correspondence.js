import api,{route,getAppContext} from '@forge/api';
import {kvs} from '@forge/kvs';
import {randomBytes,createHash} from 'node:crypto';
import { parseChangelog } from '../evidence/timeline.js';
import { composeReporterUpdate, isMailRejection, pdfKinds, reporterPdf, reporterSections } from './reporter-update.js';
const headers={'Content-Type':'application/json',Accept:'application/json'};
const hash=s=>createHash('sha256').update(s).digest('hex');
const configured=()=>process.env.CL_POSTMARK_SERVER_TOKEN && process.env.CL_MAIL_FROM && /^[^+@\s]+@[^@\s]+$/.test(process.env.CL_MAIL_REPLY_ADDRESS||'') && getAppContext().installationAri.installationId===process.env.CL_EMAIL_INSTALLATION_ID;
async function send(thread,text,attachments=[]){
 if(!configured())throw Error('Configure Postmark outbound correspondence first.');
 const [mailbox,domain]=process.env.CL_MAIL_REPLY_ADDRESS.split('@');
 const response=await api.fetch('https://api.postmarkapp.com/email',{method:'POST',headers:{...headers,'X-Postmark-Server-Token':process.env.CL_POSTMARK_SERVER_TOKEN},body:JSON.stringify({From:process.env.CL_MAIL_FROM,To:thread.sender,ReplyTo:mailbox+'+cl-'+thread.token+'@'+domain,Subject:'['+thread.key+'] Change update',TextBody:text,...(attachments.length?{Attachments:attachments}:{}),Headers:[{Name:'Auto-Submitted',Value:'auto-generated'},...(thread.message?[{Name:'In-Reply-To',Value:thread.message},{Name:'References',Value:thread.message}]:[])]})});
 if (isMailRejection(response.status)) return false;
 if (!response.ok || (await response.json()).ErrorCode !== 0) {
   throw Error('Postmark did not confirm acceptance. Check provider activity before retrying.');
 }
 return true;
}
export async function startCorrespondence(issue,mail){
 if(!configured()||!(mail.mailboxVerified||mail.codeChecked))return;
 if(!/^\d+$/.test(String(issue.id||'')))throw Error('Jira did not confirm a stable issue ID.');
 const thread={sender:mail.sender,token:randomBytes(24).toString('hex'),key:issue.key,id:String(issue.id),projectId:process.env.CL_EMAIL_PROJECT_ID,message:mail.originalMessage};
 await kvs.set('cl-thread:'+thread.id,thread,{keyPolicy:'FAIL_IF_EXISTS'});
 await kvs.set('cl-thread-token:'+thread.token,thread.id);
 let status = 'Unavailable';
 try {
   const response = await api.asApp().requestJira(route`/rest/api/3/issue/${thread.id}?fields=status,project`);
   if (response.ok) {
     const data = await response.json();
     if (String(data.fields?.project?.id) === thread.projectId) status = data.fields?.status?.name || status;
   }
 } catch { /* A confirmed new issue can still be acknowledged when its status read fails. */ }
 const accepted = await send(thread, 'Your change was received as ' + thread.key +
   '.\nCurrent status: ' + status + '\nLatest change: Jira ticket created.\n\nReply in this thread to add an update to the issue.');
 if (!accepted) throw Error('Postmark rejected the acknowledgement.');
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
async function reporterIssue(context) {
 const id = String(context.extension?.issue?.id || '');
 if (!/^\d+$/.test(id)) throw Error('Open a Jira issue.');
 const client = api.asUser();
 const [permission, visible, thread] = await Promise.all([
   client.requestJira(route`/rest/api/3/mypermissions?issueId=${id}&permissions=EDIT_ISSUES`),
   client.requestJira(route`/rest/api/3/issue/${id}?fields=project,status,summary,issuetype,priority,resolution,updated`),
   kvs.get('cl-thread:' + id)
 ]);
 if (!permission.ok || !(await permission.json()).permissions?.EDIT_ISSUES?.havePermission) {
   throw Error('Jira edit permission is required.');
 }
 const issue = visible.ok ? await visible.json() : null;
 if (!thread || thread.projectId !== String(issue?.fields?.project?.id) ||
     thread.projectId !== process.env.CL_EMAIL_PROJECT_ID || !/^[A-Z][A-Z0-9_]*-\d+$/.test(issue?.key ?? '')) {
   return null;
 }
 return { id, client, issue, thread };
}

async function recentReporterChanges(client, id) {
 try {
   const index = await client.requestJira(route`/rest/api/3/issue/${id}/changelog?startAt=0&maxResults=1`);
   if (!index.ok) return null;
   const { total } = await index.json();
   if (!Number.isSafeInteger(total) || total < 0) return null;
   if (total === 0) return { startAt: 0, events: [] };
   const start = Math.max(0, total - 25);
   const response = await client.requestJira(route`/rest/api/3/issue/${id}/changelog?startAt=${start}&maxResults=25`);
   return response.ok ? parseChangelog(await response.json()) : null;
 } catch {
   return null;
 }
}

async function prepareReporterUpdate(context, payload, source) {
 const { text, includeStatus, includeReport, includeEvidence, pdf } = payload;
 if (typeof text !== 'string' || text.length > 3000 || typeof includeStatus !== 'boolean' || typeof includeReport !== 'boolean' ||
     typeof includeEvidence !== 'boolean' || typeof pdf !== 'string' ||
     (pdf && !Object.hasOwn(pdfKinds, pdf))) throw Error('Choose valid email content.');
 const [history, evidence] = await Promise.all([
   includeStatus || pdf === 'status' ? recentReporterChanges(source.client, source.id) : null,
   includeEvidence || pdf === 'evidence' ? import('../release/read-verdicts.js')
     .then(({ readVerdicts }) => readVerdicts({ context, payload: {} })).catch(() => null) : null
 ]);
 const sections = reporterSections(source.issue, history, evidence);
 const draft = composeReporterUpdate({ sections, text, includeStatus, includeReport, includeEvidence, pdf, issueKey: source.issue.key });
 return { ...draft, digest: hash(JSON.stringify([source.id, source.thread.token, draft])) };
}

export async function previewReporterUpdate({ context, payload }) {
 if (!configured()) return { status: 'setup-required' };
 const source = await reporterIssue(context);
 if (!source) return { status: 'no-thread' };
 const draft = await prepareReporterUpdate(context, payload, source);
 return draft.body ? { status: 'ready', ...draft } : { status: 'empty' };
}

export async function publishReporterUpdate({ context, payload }) {
 const composer = Object.hasOwn(payload, 'digest');
 if (!configured()) {
   if (composer) return { status: 'setup-required' };
   throw Error('Configure Postmark outbound correspondence first.');
 }
 const source = await reporterIssue(context);
 if (!source) {
   if (composer) return { status: 'no-thread' };
   throw Error('No verified email thread for this issue.');
 }
 let text = payload?.text;
 let attachments = [];
 if (composer) {
   const draft = await prepareReporterUpdate(context, payload, source);
   if (!draft.body || draft.digest !== payload.digest) return { status: 'preview-stale' };
   text = draft.body;
   if (draft.attachment) {
     attachments = [{
       Name: draft.attachment.name,
       Content: Buffer.from(await reporterPdf(draft.attachment)).toString('base64'),
       ContentType: 'application/pdf'
     }];
   }
 } else if (typeof text !== 'string' || !text.trim() || text.length > 3000) {
   throw Error('Enter a customer-visible message.');
 }
 const attempt = 'cl-thread-send:' + hash(source.id + '\n' + text.trim() +
   (attachments.length ? '\n' + payload.digest : ''));
 await kvs.set(attempt, { at: new Date().toISOString() }, { keyPolicy: 'FAIL_IF_EXISTS' });
 if (!await send(source.thread, text.trim(), attachments)) {
   // The provider rejected the request before acceptance. A corrected retry is safe.
   await kvs.delete(attempt);
   if (composer) return { status: 'provider-rejected' };
   throw Error('Postmark rejected the email. Check the provider setup before retrying.');
 }
 return { accepted: true };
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
