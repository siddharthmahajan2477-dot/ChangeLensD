import { customerCloudEndpoint } from './customer-cloud.js';

const artifact=/^sha256:[a-f0-9]{64}$/;

export function healthEndpoint(value) {
  if (typeof value!=='string' || value.length>300 ||
      !/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9/_-]*$/i.test(value)) return null;
  const url=URL.parse(value);
  if (!url) return null;
  const endpoint=customerCloudEndpoint(url.origin);
  if (!endpoint || url.pathname.includes('//') || url.pathname==='/') return null;
  return {origin:endpoint.origin,url:endpoint.origin+url.pathname};
}

export function cloudHealthResult(status,checkedAt) {
  if (!Number.isInteger(status) || status<100 || status>599) return {state:'unavailable',checkedAt};
  return {state:status>=200 && status<300?'healthy':'unhealthy',httpStatus:status,checkedAt};
}

export function approvedRunning(approved,live) {
  const expected=artifact.test(approved?.artifact??'')?approved.artifact:null;
  if (!expected) return {status:'No approved artifact',observed:[]};
  if (!live) return {status:'Live check required',expected,observed:[]};
  const observed=[...new Set((live.rows??[]).map(row=>row.artifact).filter(value=>artifact.test(value??'')))];
  if (!['match','mixed','mixed traffic','mismatch'].includes(live.status) || !live.rows?.length ||
      live.rows.some(row=>!artifact.test(row.artifact??''))) return {status:'Comparison unavailable',expected,observed};
  const matching=observed.filter(digest=>digest===expected).length;
  return {status:matching===observed.length?'Match':matching?'Mixed running artifacts':'Mismatch',expected,observed};
}

export function passportComparison(approved, live, comparison = approvedRunning(approved, live)) {
  const observed = comparison?.observed ?? [];
  const available = ['Match', 'Mismatch', 'Mixed running artifacts'].includes(comparison?.status);
  const reason = available ? '' : !comparison?.expected ? 'No approved artifact digest for this target.' :
    !live ? 'Run a live deployment check for this environment.' :
    !observed.length ? 'The provider did not return an immutable running artifact digest.' :
    'The live check returned incomplete digest coverage for the workload.';
  return {
    approval: approved?.at ?? 'Unavailable',
    approved: comparison?.expected ?? 'Unavailable',
    observed: observed.length ? observed.join(', ') : 'Unavailable',
    status: available ? comparison.status : 'Comparison unavailable',
    reason
  };
}

export function cloudDiagnostic(httpStatus) {
  return ({401:{reason:'authentication-required',message:'The provider rejected authentication. Update credentials, then retest.'},
    403:{reason:'access-denied',message:'The provider denied access. Check the read permissions, then retest.'},
    404:{reason:'resource-not-found',message:'The workload was not found or is hidden from this account. Check the resource and permissions.'},
    429:{reason:'rate-limited',message:'The provider rate-limited this request. Wait before retesting.'}})[httpStatus] ?? null;
}

export function rollbackTimeline(request) {
  if (!request) return [];
  const steps=[];
  const add=(stage,at,by)=>{if(typeof at==='string'&&Number.isFinite(Date.parse(at)))steps.push({stage,at,...(by?{by}:{})});};
  add('Requested',request.requestedAt,request.requester);
  add('Approved',request.approvedAt,request.approver);
  if(request.status==='dispatching') steps.push({stage:'Dispatch in progress'});
  if(request.dispatchStatus) {
    const names={dispatched:'CI accepted dispatch','dispatch-rejected':'CI rejected dispatch','dispatch-unconfirmed':'CI dispatch unconfirmed'};
    if(names[request.dispatchStatus]) add(names[request.dispatchStatus],request.dispatchAt);
  } else if (['dispatched','dispatch-rejected','dispatch-unconfirmed'].includes(request.status)) {
    const names={dispatched:'CI accepted dispatch','dispatch-rejected':'CI rejected dispatch','dispatch-unconfirmed':'CI dispatch unconfirmed'};
    steps.push({stage:names[request.status]});
  }
  add('Cancelled',request.cancelledAt,request.cancelledBy);
  add('Restore verified by signed receipt',request.receiptAt);
  if (['dispatched','dispatch-unconfirmed'].includes(request.status) && !request.receiptAt) steps.push({stage:'Awaiting signed restore result'});
  return steps;
}
