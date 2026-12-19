import { checkTitle } from './display-values.js';
import {validateChecklist} from '../evidence/readiness.js';

export function projectBrief(report) {
  const {rows,counts,baseline}=report;
  if (!counts || !Array.isArray(rows)) throw Error('Report unavailable');
  const open=rows.filter(r=>r.done===false);
  const coverage=(report.complete?'Visible project work':'Partial project results')+' · '+report.checklistCoverage+' checklists inspected';
  const delta=Number.isFinite(baseline?.counts?.completed)?counts.completed-baseline.counts.completed:null;
  const progress=counts.completed+' of '+counts.observed+' visible items complete · '+counts.overdue+' overdue'+
    (delta===null?'':' · Completed count '+(delta>0?'+':'')+delta+' vs saved baseline');
  const priority=r=>r.readiness==='blocked'?0:r.overdue?1:!r.assignee?2:3;
  const next=[...open].sort((a,b)=>priority(a)-priority(b)||Number(b.isMine===true)-Number(a.isMine===true)||
    (a.dueDate||'9999').localeCompare(b.dueDate||'9999'))[0];
  if(!next)return {progress,coverage,next:counts.unknownStatus?'Check items with unknown status.':rows.length?'No open work in these results.':'No visible work items yet.'};
  const action=['Review blocked checks','Follow up on the missed deadline','Assign an owner','Continue work'][priority(next)];
  return {progress,coverage,next:action+' · '+next.key+' — '+next.summary,key:next.key};
}

export function issueBrief(issue, snapshot){
  const progress=issue.key+' · '+issue.status+' · '+issue.assignee+
    (/^\d{4}-\d{2}-\d{2}$/.test(issue.dueDate)?' · Due '+issue.dueDate:'');
  let check;
  if(snapshot?.status==='found')check=validateChecklist(snapshot);
  const coverage=check?'Saved checklist · '+check.checks.filter(c=>c.status==='pass').length+' marked passed of '+check.checks.length:
    snapshot?.status==='none'?'No saved checklist':'Checklist unavailable or incomplete';
  const reason=check?.result.reasons[0];
  const item=check?.checks.find(c=>c.id===reason?.checkId);
  if(issue.done===true)return {progress,coverage,next:'Issue complete. Review its recorded outcome.',key:issue.key};
  const next=item?'Review '+checkTitle(item.name):check?.result.status==='ready'?'Review release readiness.':'Inspect the checklist and its evidence.';
  return {progress,coverage,next,feature:check?.result.status==='ready'?'Release Readiness Dashboard':'Saved Review Checklists'};
}
