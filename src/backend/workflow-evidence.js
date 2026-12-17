export async function readTaskEvidence(req,ops,baseline) {
  const tasks=[], unavailable=[];
  async function read(label,fn) {
    try {return await fn();} catch {unavailable.push(label);return null;}
  }
  const [release,owner,intake,links,crm,base,settings]=await Promise.all([
    read('Release readiness',()=>ops.getReleaseReadiness(req)),
    read('Owner acknowledgement',()=>ops.getOwnerAcknowledgement(req)),
    read('Intake',()=>ops.getIntakeReceipt(req)),
    read('Linked work',()=>ops.getIssueContext(req)),
    read('Customer links',()=>ops.jiraCrm({...req,payload:{action:'overview'}})),
    read('Report baseline',()=>baseline(req.context)),
    read('Release settings',()=>ops.getConnectionSettings(req))
  ]);
  function add(title,feature,complete,detail){ tasks.push({title,feature,complete,detail}); }
  if(owner?.assigned) add('Acknowledge ownership','Owner Acknowledgement',Boolean(owner.at),owner.at || 'Awaiting current owner');
  if(intake?.status==='recorded') add('Record automatic intake','Automatic Jira Intake',true,req.context.extension.issue.key);
  if(links?.links?.length || links?.subtasks?.length) add('Link related work','Linked Work and Subtask Tracking',true,[...links.links,...links.subtasks].map(row=>row.key).join(', '));
  if(crm?.status==='ok' && crm.issue?.accounts?.length) add('Link customer account','Optional CRM',true,crm.issue.key);
  if(base?.at) add('Save project report baseline','Project Reports and Saved Baselines',true,base.at);
  if(settings?.policy) add('Configure release policy','Guided Release Readiness Setup',true,'Project policy configured');
  for(const consumer of release?.consumers?.rows || []) {
    if(consumer.reviewedAt) add('Review consumer impact','Consumer Impact Mapping',true,consumer.key+' · '+consumer.reviewedAt);
  }
  const subject = release?.artifact?.subject;
  if (subject && release.approval && release.digest) {
    const events = await read('Deployment receipts', () => ops.getReleaseOutcomes(req));
    const match = events?.rows?.find(event => event.kind === 'deployment' && event.approval === release.digest &&
      event.subject && Object.keys(subject).every(key => event.subject[key] === subject[key]));
    if (match) add('Record signed deployment outcome','Signed Deployment and Rollback Records',true,match.state+' · '+match.at);
    else if (events?.partial) unavailable.push('Complete deployment receipt history');
  }
  return {tasks,unavailable,commit:release?.target?.commit,runId:release?.target?.runId,
    artifact:release?.target?.artifact,status:release?.status,approval:release?.approval};
}
