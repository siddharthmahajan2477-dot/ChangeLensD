export const editSnapshot = Symbol('editSnapshot');
const saved = r => r.status === 'saved' || r.saved === true;
const created = r => r.status === 'created' && Boolean(r.issueKey);
const dated = r => Boolean(r.at);
const queued = r => r.status === 'queued';
export const receiptRules = {
  saveReview: ['Checklist or decision',saved],
  addEvidenceReport: ['Team evidence report',saved],
  setConsumerMapping: ['Consumer mapping',saved],
  recordOperationalReview: ['Operational review',saved],
  saveReviewLink: ['Review link',saved],
  saveTeamAction: ['Team action',saved],
  saveReleaseTarget: ['Release target',saved],
  saveReleasePolicy: ['Project release policy',saved,'project'],
  saveAutomationSettings: ['Project automation settings',saved,'project'],
  saveWorkflowSettings: ['Project workflow settings',saved,'project'],
  saveChecklistTemplate: ['Project checklist template',saved,'project'],
  saveIntakeConfig: ['Project intake configuration',saved,'project'],
  setSelfReminderPreferences: ['Reminder preferences',saved,'project'],
  approveReleaseSnapshot: ['Release approval',dated],
  issueReleasePassport: ['Release Passport issued',r=>Boolean(r.passport && r.expiresAt)],
  acknowledgeOwnership: ['Owner acknowledgement',dated],
  submitChange: ['Change created',created],
  createSubtask: ['Subtask created',created],
  jiraCrm: ['Customer record',saved],
  rehearsal: ['Rehearsal or customer follow-up',r=>saved(r)||r.accepted===true],
  saveConfluenceProposal: ['Confluence proposal',r=>Boolean(r.code && r.expires)],
  approveConfluenceProposal: ['Confluence approval',r=>r.status==='approved'],
  publishConfluenceProposal: ['Confluence publication',r=>r.status==='published'],
  saveDiagramSticky: ['Shared sticky note',saved],
  getProjectReport: ['Report baseline',r=>Boolean(r.baseline?.at),'project'],
  publishReporterUpdate: ['Reporter update requested',r=>r.accepted===true],
  exceptionSettings: ['Exception subscription',(r,p)=>typeof p.enabled==='boolean' && r.enabled===p.enabled,'project'],
  requestReviewEvidence: ['Evidence request',r=>saved(r)||queued(r)],
  escalateOverdueIssue: ['Escalation requested',queued],
  notifyCurrentAssignee: ['Reminder requested',queued],
  retryRateLimitedReminder: ['Reminder retry',queued,'project'],
  createPrivateNote: ['Private note created',r=>Boolean(r.code && r.expires),'project'],
  openPrivateNote: ['Private note opened',r=>Boolean(r.expires && (r.envelope || typeof r.text==='string')),'project'],
  revokePrivateNote: ['Private note revoked',r=>r.revoked===true,'project']
};

export function classifyEdit(name,context,payload,result) {
  const rule=Object.hasOwn(receiptRules,name) && receiptRules[name];
  if (!rule || !result || !rule[1](result,payload)) return null;
  let scope='project:'+context.extension.project.id;
  if(rule[2]!=='project'){
    const key=context.extension.issue?.key || payload.issueKey || result.issueKey;
    if(key)scope='issue:'+String(key).toUpperCase();
  }
  let value;
  if(name==='saveReleaseTarget' && /^[a-f0-9]{40}$/i.test(payload.commit || '')) value=payload.commit;
  if(name==='setConsumerMapping' && ['confirmed','not-affected','unreviewed'].includes(payload.state)) value=payload.state;
  if(name==='saveReview' && payload.kind==='checklist' && Array.isArray(payload.checks)) value=payload.checks.length+' saved checks';
  return {scope,label:rule[0],...(value ? {value} : {})};
}
