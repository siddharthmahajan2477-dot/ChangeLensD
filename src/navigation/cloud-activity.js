const DAY = 86400000;
function dateKey(value) {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? new Date(at).toISOString().slice(0,10) : null;
}

export function deploymentGraph(data, range) {
  const lengths = { week:7, month:30, year:365 };
  const today = dateKey(data.checkedAt);
  if (!today || (!Object.hasOwn(lengths, range) && range !== 'since')) throw Error('Choose a supported activity range.');
  const end = Date.parse(today + 'T00:00:00Z');
  const deployed = data.records.filter(row => row.kind === 'deployment');
  const first = deployed.map(row => dateKey(row.at)).filter(Boolean).sort()[0];
  if (range === 'since' && !first) return null;
  const start = range === 'since' ? Date.parse(first+'T00:00:00Z') : end - (lengths[range]-1)*DAY;
  if (start > end) return null;
  // Keep a graph bounded even if the issue has an unusually long deployment history.
  const stride = Math.max(1,Math.ceil((1+(end-start)/DAY)/730));
  const span = stride * DAY;
  const days = new Map();
  for (let time = start; time <= end; time += span) days.set(time,0);
  const totals = {deployed:0, failed:0, 'rolled-back':0};
  for (const event of deployed) {
    const day = dateKey(event.at);
    if (!day) continue;
    const at = Date.parse(day+'T00:00:00Z');
    if (at < start || at > end) continue;
    const bucket = start + Math.floor((at-start)/span)*span;
    days.set(bucket,days.get(bucket)+1);
    if (Object.hasOwn(totals,event.state)) totals[event.state]++;
  }
  return {
    issue: data.issueKey + ' · ' + (data.environment || 'No environment'),
    period: new Date(start).toISOString().slice(0,10) + ' to ' + today + ' UTC' + (stride > 1 ? ' · ' + stride + '-day groups' : ''),
    coverage: data.partial ? 'Partial coverage. Positive counts are minimums. Gray indicates unavailable.'
      : 'Counts signed deployment outcomes recorded for this Jira issue.',
    totals: totals.deployed+' deployed · '+totals.failed+' failed · '+totals['rolled-back']+' rolled back',
    series: Array.from(days,([time,count])=>({date:new Date(time).toISOString().slice(0,10), count:data.partial && !count ? null : count}))
  };
}
