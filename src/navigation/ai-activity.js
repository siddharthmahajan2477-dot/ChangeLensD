import { aiActivityRow } from '../rovo/ai-action-core.js';

const day = 86400000;
export function aiReportSnapshot(data) {
  const rows = data.rows.map(aiActivityRow);
  const counts = { drafted:rows.length, awaitingApproval:0, completed:0, failed:0, unconfirmed:0, expired:0 };
  for (const row of rows) {
    if (row.status === 'awaiting approval') counts.awaitingApproval++;
    else if (row.status === 'posted' && row.commentId && row.link) counts.completed++;
    else if (row.status === 'failed') counts.failed++;
    else if (row.status === 'expired') counts.expired++;
    else counts.unconfirmed++;
  }
  return {
    'Jira issue':data.issueKey,
    'Last checked':data.checkedAt,
    'Current situation':counts.awaitingApproval+' awaiting approval · '+counts.unconfirmed+' unconfirmed',
    'Current evidence':counts.completed+' Jira-confirmed comments',
    'What’s needed':counts.awaitingApproval ? 'Review the pending drafts in Jira.' :
      counts.unconfirmed ? 'Verify unconfirmed attempts in Jira before taking further action.' : 'No draft approvals pending.',
    'Changes done':counts.completed+' comments posted',
    'Action counts':counts,
    'Coverage':data.partial ? 'Partial action history for the current user and issue.' : 'Recorded MCP comment actions for the current user and issue.',
    rows
  };
}

export function aiActivitySeries(data, range) {
  const lengths = {week:7,month:30,year:365};
  const midnight = at => Math.floor(Date.parse(at)/day)*day;
  const end=midnight(data.checkedAt);
  const oldest=data.rows.reduce((first,row)=>Math.min(first,midnight(row.createdAt)),end);
  const start=range==='since'?oldest:end-(lengths[range]-1)*day;
  if (!Number.isFinite(start) || start>end || (range==='since'&&!data.rows.length)) return null;
  const stride=Math.max(1,Math.ceil((1+(end-start)/day)/730)), step=day*stride;
  const buckets=new Map();
  for(let at=start;at<=end;at+=step)buckets.set(at,0);
  for(const row of data.rows) {
    const at=midnight(row.updatedAt);
    if (row.status!=='posted'||!row.commentId||!row.link||at<start||at>end||!Number.isFinite(at)) continue;
    const bucket=start+Math.floor((at-start)/step)*step;
    buckets.set(bucket,buckets.get(bucket)+1);
  }
  const date=value=>new Date(value).toISOString().slice(0,10);
  return {period:date(start)+' to '+date(end)+' UTC'+(stride>1?' · '+stride+'-day groups':''),
    days:[...buckets].map(([at,count])=>({date:date(at),count:data.partial&&!count?null:count}))};
}
