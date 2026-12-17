import api,{route} from '@forge/api';
import {kvs} from '@forge/kvs';
import {createHash} from 'node:crypto';

const subjects={
  regression:'ChangeLens: Regression reproduced',
  missing:'ChangeLens: Result not received',
  fixed:'ChangeLens: Customer update blocked'
};

export async function requestEvidenceNotice(issue,kind,recipients,identity){
  const status=issue.fields?.status?.name?.trim().toLowerCase();
  if (status==='waiting on others' || !recipients.length) return false;
  // Reserve before requesting Jira delivery. Ambiguous outcomes retain the reservation.
  const key='cl-evidence-notice:'+createHash('sha256').update(JSON.stringify([issue.id,kind,identity])).digest('hex');
  try { await kvs.set(key,true,{keyPolicy:'FAIL_IF_EXISTS'}); }
  catch { return false; }
  const result=await api.asUser().requestJira(route`/rest/api/3/issue/${issue.key}/notify`,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({subject:subjects[kind],textBody:subjects[kind]+' for '+issue.key+'. Open ChangeLens to review the evidence and next action.',
      to:{users:[...new Set(recipients)].map(accountId=>({accountId}))}})
  });
  if(result.status===429) await kvs.delete(key);
  return result.status===204;
}

export function criterionNoticeKind(verdict){
  if(verdict==='Regression reproduced') return 'regression';
  if(verdict==='Result not received') return 'missing';
  return null;
}
