import {editKey,editLabels,readEdits} from './edit-receipts.js';
import api,{route} from '@forge/api';
import {kvs} from '@forge/kvs';
import {createHash} from 'node:crypto';
import {groupedChanges} from '../navigation/grouped-changes.js';

const digest = value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function json(path) {
  const response = await api.asUser().requestJira(path);
  if (!response.ok) throw Error('Jira evidence unavailable.');
  return response.json();
}
async function preview({context,payload}) {
  const key=context.extension.issue?.key || payload.issueKey;
  const issue=await json(route`/rest/api/3/issue/${key}?fields=project,assignee,status`);
  if(String(issue.fields.project.id)!==String(context.extension.project.id)) throw Error('Project mismatch.');
  const owner=issue.fields.assignee;
  const store='cl-review-update:'+digest([context.accountId,issue.id]);
  const saved=await kvs.get(store);
  const cursor=typeof saved==='string'?saved:(saved?.jira || '0');
  const edits={...saved?.edits};
  const first=await json(route`/rest/api/3/issue/${issue.id}/changelog?maxResults=100`);
  if (!Number.isSafeInteger(first.total) || first.total < 0 || !Array.isArray(first.values)) throw Error('Jira history coverage is unavailable.');
  let offset=Math.max(0,first.total-100);
  let page=offset ? await json(route`/rest/api/3/issue/${issue.id}/changelog?startAt=${offset}&maxResults=100`) : first;
  if (!Array.isArray(page.values) || page.values.length !== first.total - offset) throw Error('Jira history changed. Refresh.');
  const last=page.values.at(-1)?.id || cursor;
  const entries=[...page.values];
  const needsEarlier = () => offset > 0 && BigInt(page.values[0].id) > BigInt(cursor);
  while (needsEarlier() && entries.length < 500) {
    const size=Math.min(offset,100);
    offset-=size;
    page=offset===0 ? {values:first.values.slice(0,size)} : await json(route`/rest/api/3/issue/${issue.id}/changelog?startAt=${offset}&maxResults=${size}`);
    if(page.values.length!==size)throw Error('History changed. Refresh.');
    entries.unshift(...page.values);
  }
  const limited = needsEarlier();
  const rows=groupedChanges(entries,context.accountId,cursor);
  const changes=await Promise.all(Object.entries(editLabels).map(async ([name,label])=>({name,label,receipt:await kvs.get(editKey(context.accountId,issue.id,name))})));
  for(const receipt of await readEdits(context,'issue:'+issue.key)){
    const prior=changes.find(change=>change.name===receipt.name);
    if(prior){prior.receipt=receipt;prior.label=receipt.label;}
    else changes.push({name:receipt.name,label:receipt.label,receipt});
  }
  for(const {name,label,receipt} of changes) if(receipt && (edits[name]?.id || edits[name])!==receipt.id){
    const baseline=edits[name]?.after ?? receipt.before;
    if(!receipt.after || receipt.after!==baseline) rows.push({field:'ChangeLens · '+label,from:edits[name]?.value || 'Previous review',to:receipt.value || 'Saved '+receipt.at});
    edits[name]={id:receipt.id,...(receipt.value ? {value:receipt.value}:{}),...(receipt.after ? {after:receipt.after}:{})};
  }
  const recipient=owner?.displayName || 'Unassigned';
  const token=digest([issue.id,cursor,last,edits,owner?.accountId,rows,issue.fields.status?.name]);
  return {store,last:{jira:last,edits},cursor:digest(saved ?? '0'),owner:owner?.accountId,view:{issueKey:issue.key,rows,recipient,hasRecipient:Boolean(owner?.accountId),token,
    status:issue.fields.status?.name,limited}};
}
export async function reviewUpdate(request) {
  return (await preview(request)).view;
}
export async function notifyReviewedChanges(request) {
  const {view,store,last,cursor,owner}=await preview(request);
  if(view.limited || !owner || !view.rows.length || view.token!==request.payload.token)
    return {message:'Changes or recipient changed. Refresh the preview.'};
  const marker=store+':after:'+cursor;
  try { await kvs.set(marker,'pending',{keyPolicy:'FAIL_IF_EXISTS'}); }
  catch { return {message:'Could not reserve a new request. Check the previous attempt before retrying.'}; }
  const lines=view.rows.map(row=>row.field+': '+row.from+' → '+row.to);
  const response=await api.asUser().requestJira(route`/rest/api/3/issue/${view.issueKey}/notify`,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({subject:'ChangeLens update · '+view.issueKey,textBody:[view.issueKey,...lines,'Current status: '+view.status].join('\n'),to:{users:[{accountId:owner}]}})
  });
  if(response.status!==204) {
    const retryable = response.status >= 400 && response.status < 500 && response.status !== 408;
    if (retryable) await kvs.delete(marker);
    let detail = '';
    if (response.status === 403) {
      const body = await response.text().catch(() => '');
      if (/scope does not match|insufficient.scope|missing required scope/i.test(body)) {
        detail = ' Jira reported an OAuth scope mismatch. Check the installed development version and its approved Jira scopes.';
      } else if (/app access (?:rule|policy)|blocked by (?:an? )?(?:app access|data security) policy/i.test(body)) {
        detail = ' Jira reported an app access restriction. Ask the site administrator to review ChangeLens access for this project.';
      } else if (/browse projects|issue.level security|(?:do not|does not) have permission/i.test(body)) {
        detail = ' Jira reported a permission restriction. Check Browse Projects and issue security for the signed-in account.';
      }
      const requestId = response.headers.get('atl-traceid') ?? response.headers.get('x-arequestid');
      if (requestId && /^[A-Za-z0-9_-]{1,80}$/.test(requestId)) detail += ' Jira request ID ' + requestId + '.';
    }
    return {message:'Jira did not confirm the request (HTTP '+response.status+').'+detail,retryable};
  }
  await kvs.transact().set(store,last).set(marker,'requested',undefined,{ttl:{unit:'DAYS',value:1}}).execute();
  return {message:'Requested'};
}

export async function reviewProjectUpdates({context,payload}) {
 const project=String(context.extension.project.id);
 if(!/^\d+$/.test(project))throw Error('Invalid project.');
 const query={jql:'project = '+project+' ORDER BY key ASC',fields:['summary'],maxResults:5};
 if(payload.cursor) query.nextPageToken=payload.cursor;
 const response=await api.asUser().requestJira(route`/rest/api/3/search/jql`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(query)});
 if(!response.ok)throw Error('Issue list unavailable.');
 const page=await response.json();
 const issues=await Promise.all(page.issues.map(async issue=>{
   try {const result=await reviewUpdate({context:{...context,extension:{...context.extension,issue:null}},payload:{issueKey:issue.key}});return {...result,summary:issue.fields.summary};}
   catch{return {issueKey:issue.key,unavailable:true};}
 }));
 const projectEdits=payload.cursor ? [] : await readEdits(context,'project:'+project);
 return {issues,next:page.nextPageToken || null,projectEdits:projectEdits.filter(edit=>!edit.after || edit.after!==edit.before).map(({label,at})=>({label,at}))};
}
export function notifyProjectIssueUpdate({context,payload}){
 return notifyReviewedChanges({context:{...context,extension:{...context.extension,issue:null}},payload});
}
