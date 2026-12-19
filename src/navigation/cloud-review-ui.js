import { setDisplayText } from './display-values.js';
import { proofStatus } from '../release/proof-status.js';
import { passportComparison } from '../release/cloud-verification.js';
import { cloudReviewAction } from './home-next-action.js';
import { mountCloudConnections } from './cloud-connections-ui.js';
import { reportButtons } from './report-download.js';
import { drawChart } from './daily-changes.js';
import { deploymentGraph } from './cloud-activity.js';
import { reportPresentation } from './report-presentation.js';

function element(tag, text) {
  const el = document.createElement(tag);
  if (text) setDisplayText(el,text);
  return el;
}

const pdfStyle=reportPresentation('cloud',{pdfOnly:true});

export function mountCloudReview(host, invoke, { issueKey, active, cloudSetup, openReleaseReview, connectionHost = host }) {
  const status = element('p');
  const recoveryAction=element('button');
  recoveryAction.type='button';
  recoveryAction.hidden=true;
  const feedback=element('div');
  feedback.className='cl-inline-feedback';
  feedback.append(status,recoveryAction);
  const next=element('section');
  next.className='cl-home-next-action';
  const nextDetail=element('p','Reading deployment evidence…');
  next.append(element('h3','Next action'),nextDetail);
  function offerFix(label,run){
    recoveryAction.textContent=label;
    recoveryAction.onclick=run;
    recoveryAction.hidden=false;
  }
  status.setAttribute('role', 'status');
  const refresh = element('button', 'Refresh deployment evidence');
  refresh.type = 'button';
  const liveCheck = element('button', 'Check live deployment');
  liveCheck.type = 'button';
  const label = element('label', 'Environment ');
  const environment = element('select');
  environment.disabled = true;
  label.append(environment);
  const overview = element('div');
  const verificationPanel=element('section');
  verificationPanel.className='cl-cloud-verification';
  host.dataset.cloudVerification='true';
  const history = element('details');
  history.append(element('summary', 'Signed deployment and rollout history'));
  const events = element('div');
  history.append(events);
  const recovery = element('details');
  const recoveryBody = element('div');
  recovery.append(element('summary', 'Backup and restore evidence'), recoveryBody);
  const rollback = element('details');
  const rollbackBody = element('div');
  rollback.append(element('summary','Request rollback'),rollbackBody);
  const reports = element('details');
  reports.append(element('summary', 'Cloud reports'));
  const summaryReport = element('div');
  const graphReport = element('div');
  const detailReport = element('div');
  reports.append(summaryReport, graphReport, detailReport);
  let snapshot, graph, detail, currentData;
  const range = element('select');
  const rangeLabel = element('label', 'Date range ');
  for (const [value,label] of [['week','Week'],['month','Month'],['year','Year'],['since','Since first recorded outcome']]) range.add(new Option(label,value));
  range.value='month';
  rangeLabel.append(range);
  const graphStatus = element('p');
  graphStatus.setAttribute('role','status');
  for (const [target, title] of [[summaryReport,'Cloud Summary'],[graphReport,'Cloud Activity Graph'],[detailReport,'Cloud Detailed Report']]) {
    const refreshReport=element('button','Refresh report');
    refreshReport.type='button';
    refreshReport.onclick=()=>{if(!refresh.disabled)void load(Boolean(currentData?.live));};
    target.append(element('h4', title),refreshReport);
  }

  graphReport.append(rangeLabel,graphStatus);
  const resetSummary = reportButtons(summaryReport, 'Cloud Summary', () => snapshot, pdfStyle);
  const resetGraph = reportButtons(graphReport, 'Cloud Activity Graph', () => graph, value => ({
    ...pdfStyle,
    drawPage(canvas, index) {
      if (index !== 0) return;
      const ctx = canvas.getContext('2d');
      const max = Math.max(4, Math.ceil(Math.max(...value.series.map(day => day.count ?? 0)) / 4) * 4);
      drawChart(ctx, value.series, 330, 'bar', max, 'Recorded deployment outcomes per day');
      drawChart(ctx, value.series, 860, 'line', max, 'Daily outcome trend');
    },
    lines: ['Cloud Activity Graph', value.issue, value.period, value.coverage, value.totals]
  }));
  const resetDetail = reportButtons(detailReport, 'Cloud Detailed Report', () => detail, pdfStyle);
  host.append(next);
  const setup=mountCloudConnections(connectionHost,invoke,() => { if (active() && !refresh.disabled) void load(false,''); },cloudSetup);
  host.append(refresh,label,feedback,verificationPanel,overview,history,recovery,rollback,reports);
  liveCheck.className='cl-next-primary';
  function setGraph() {
    resetGraph();
    graph = currentData ? deploymentGraph(currentData,range.value) : null;
    graphStatus.textContent = currentData && !graph ? 'No signed deployment outcomes available for this range.' : '';
  }
  range.onchange = setGraph;

  function clear() {
    snapshot = graph = detail = currentData = undefined;
    resetSummary();
    resetGraph();
    resetDetail();
    overview.replaceChildren();
    verificationPanel.replaceChildren();
    events.replaceChildren();
    recoveryBody.replaceChildren();
    rollbackBody.replaceChildren();
  }

  function show(data) {
    currentData = data;
    environment.replaceChildren(...data.environments.map(name => new Option(name, name)));
    environment.value = data.environment || '';
    environment.disabled = !data.environments.length;
    const observed = data.observation;
    const deployment = data.deployment;
    const recorded = deployment ? deployment.state + ' · ' + deployment.subject.artifact : 'No signed deployment outcome available.';
    const liveDeployment = data.live?.deploymentId
      ? [data.live.provider,data.live.scope,data.live.deploymentId,data.live.commit].filter(Boolean).join(' · ') : null;
    const confirmation = observed ? observed.status + ' · ' + observed.revision + ' · ' + observed.reviewer + ' · ' + observed.at :
      data.verification ? 'Awaiting manual confirmation' : 'No complete signed outcome available to verify';
    const health=data.health;
    const comparison=data.comparison;
    const healthLabel=health?.state==='healthy'?'Reachable':health?.state==='unhealthy'?'Health URL returned an error':
      health?.state==='configured'?'Ready to check':health?.state==='unconfigured'?'Setup needed':'Unavailable';
    const healthDetail=[healthLabel,health?.httpStatus ? 'HTTP '+health.httpStatus : null,health?.checkedAt].filter(Boolean).join(' · ');
    const comparisonDetail=comparison?.status??'Unavailable';
    if (comparisonDetail === 'No approved artifact' && openReleaseReview) {
      offerFix('Open release review', openReleaseReview);
    }
    const recoveryEvidence = data.recovery;
    const rollbackRequest = data.rollback?.request;
    const recoveryDetail = [
      recoveryEvidence?.backup ? 'Backup · '+recoveryEvidence.backup.at : null,
      recoveryEvidence?.restore ? 'Verified restore · '+recoveryEvidence.restore.at : null,
      rollbackRequest ? 'Rollback · '+rollbackRequest.status : null,
      recoveryEvidence?.status === 'partial' ? 'Partial evidence' : null
    ].filter(Boolean).join(' · ') || 'Recovery evidence unavailable';
    const evidenceSummary=element('dl');
    evidenceSummary.className='cl-home-snapshot';
    evidenceSummary.append(element('dt','App health'),element('dd',healthDetail), element('dt','Recovery'), element('dd',recoveryDetail));
    const passport = passportComparison(data.approved, data.live, comparison);
    const comparisonGrid = element('dl');
    comparisonGrid.className = 'cl-passport-comparison';
    for (const [label, value] of [
      ['Approval recorded at', passport.approval], ['Approved SHA-256 digest', passport.approved],
      ['Observed SHA-256 digests', passport.observed]
    ]) {
      const item = element('div');
      item.append(element('dt', label), element('dd', value));
      comparisonGrid.append(item);
    }
    const comparisonLabel = passport.status === 'Match' ? proofStatus.verified :
      passport.status === 'Mismatch' || passport.status === 'Mixed running artifacts' ? proofStatus.blocked : proofStatus.unavailable;
    verificationPanel.append(element('h3', 'Release verification'), comparisonGrid,
      element('strong', comparisonLabel + ' · ' + passport.status));
    if (passport.reason) verificationPanel.append(element('p', passport.reason));
    const healthAction=element('button',health?.state==='unconfigured'?'Configure health check':'Check app health');
    healthAction.type='button';
    healthAction.disabled=!data.environment;
    healthAction.onclick=()=>health?.state==='unconfigured'?setup.openHealth(data.environment):load(Boolean(data.live),data.environment,true);
    const recoveryDetails = element('button', 'Open recovery evidence');
    recoveryDetails.type = 'button';
    recoveryDetails.onclick = () => {
      recovery.open = true;
      recovery.querySelector('summary').focus();
    };
    verificationPanel.append(evidenceSummary,healthAction,recoveryDetails);
    if(data.live?.diagnostic) verificationPanel.append(element('p',data.live.diagnostic.message));
    const formatRecovery = row => row ? [row.at,row.provider,row.resource,row.recoveryPoint].join(' · ') : 'Unavailable';
    snapshot = {
      Issue: data.issueKey, Environment: data.environment, 'Last checked': data.checkedAt,
      'Approval for current target': data.approved ? data.approved.artifact + ' · ' + data.approved.commit : 'Unavailable',
      'Last signed outcome': recorded, 'Native live check': data.live ? data.live.status + (data.live.reason ? ' · ' + data.live.reason : ' · ' + data.live.checkedAt) : 'Not checked',
      ...(liveDeployment ? {'Provider deployment observed':liveDeployment} : {}),
      ...(data.live?.versions ? {'Active version traffic':data.live.versions.map(row=>row.id+' · '+row.percent+'%').join(', ')} : {}),
      ...(data.live?.machines ? {'Started machine images':data.live.machines.map(row=>row.id+' · '+row.digest).join(', ')} : {}),
      ...(data.live?.resourceId ? {'Provider workload observed':[data.live.provider,data.live.scope,data.live.resourceId,data.live.reportedImage].filter(Boolean).join(' · ')} : {}),
      ...(data.live?.activeDeployments ? {'Active deployments':data.live.activeDeployments.map(row=>[row.id,row.role].filter(Boolean).join(' · ')).join(', ')} : {}),
      ...(data.zohoRun ? {'AppSail Development · signed CI result':[
        data.zohoRun.status==='succeeded'?'Deployment command succeeded':'Deployment command failed',
        'Run '+data.zohoRun.runId,'Exit '+data.zohoRun.exitCode,data.zohoRun.commit,data.zohoRun.at
      ].join(' · ')} : {}),
      'Manual cloud verification': confirmation,
      'Approved vs running':comparisonDetail,
      'Observed artifact digests':comparison?.observed?.join(', ') || 'Unavailable',
      'Post-deploy health check':healthDetail,
      'Live comparison target': data.live?.expected || 'Unavailable',
      'Latest successful backup': formatRecovery(recoveryEvidence?.backup),
      'Last verified restore': formatRecovery(recoveryEvidence?.restore),
      'Recovery coverage': recoveryEvidence?.status || 'Unavailable',
      'Rollback request': data.rollback?.request?.status || 'None recorded',
      'History coverage': data.partial ? 'Partial receipts' : 'Complete returned receipt history'
    };
    const summary = element('dl');
    summary.className = 'cl-home-snapshot';
    for (const [key, value] of Object.entries(snapshot)) summary.append(element('dt',key),element('dd',value || 'Unavailable'));
    overview.append(summary);
    if (data.live?.provider) overview.append(element('p', [data.live.provider,data.live.scope].filter(Boolean).join(' · ')));
    for (const row of data.live?.rows ?? []) {
      overview.append(element('p', row.revision + ' · ' + (row.tasks ? row.tasks+' running task(s)' : row.percent+'% traffic') + ' · ' + (row.artifact || 'Digest unavailable')));
    }
    if (data.live?.consoleUrl) {
      const link = element('a', 'Open cloud console');
      link.href = data.live.consoleUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      overview.append(link);
    }
    for (const [title,row] of [['Latest successful backup',recoveryEvidence?.backup],['Last verified restore',recoveryEvidence?.restore]]) {
      recoveryBody.append(element('p', title + ' · ' + formatRecovery(row)));
      if (row?.source) {
        const link = element('a','Open recovery evidence');
        link.href=row.source;
        link.target='_blank';
        link.rel='noopener noreferrer';
        recoveryBody.append(link);
      }
    }
    if (recoveryEvidence?.status !== 'loaded') recoveryBody.append(element('p','Recovery evidence · ' + (recoveryEvidence?.status || 'unavailable')));
    showRollback(data);
    if (data.verification) {
      const form = element('form');
      const revision = element('input');
      revision.required = true;
      revision.maxLength = 150;
      const digest = element('input');
      digest.required = true;
      digest.maxLength = 71;
      digest.pattern = 'sha256:[a-f0-9]{64}';
      const revisionLabel = element('label', 'Observed cloud revision ');
      revisionLabel.append(revision);
      const digestLabel = element('label', 'Observed artifact digest ');
      digestLabel.append(digest);
      const submit = element('button', 'Record console verification');
      form.append(element('p','Check the mapped environment in your cloud console and enter the observed values.'),
        revisionLabel, digestLabel, submit);
      form.onsubmit = async event => {
        event.preventDefault();
        if (event.isTrusted !== true || refresh.disabled || submit.disabled || !active()) return;
        submit.disabled = refresh.disabled = environment.disabled = true;
        try {
          await invoke('recordCloudReview', { ...(issueKey ? { issueKey } : {}), environment: data.environment,
            receipt: data.verification.receipt, revision: revision.value, digest: digest.value });
          if (active()) await load(Boolean(data.live));
        } catch {
          if (active()) status.textContent = 'Could not record verification. Refresh the receipt and check Jira edit access.';
        } finally {
          refresh.disabled = submit.disabled = false;
          environment.disabled = !environment.options.length;
        }
      };
      overview.append(form);
    }
    for (const row of data.records) {
      const item = element('article');
      item.append(element('strong', row.kind + ' · ' + row.state),
        element('p', row.at + ' · ' + row.subject.commit + ' · ' + row.subject.artifact));
      if (row.restored) item.append(element('p', 'Restored · ' + row.restored.commit + ' · ' + row.restored.artifact));
      events.append(item);
    }
    if (!data.records.length) events.append(element('p', 'No signed outcomes in this environment.'));
    detail = { ...snapshot, Observation: observed, Receipts: data.records, 'Live cloud evidence': data.live,
      'Backup and restore receipts':recoveryEvidence?.rows ?? [], 'Rollback request':data.rollback?.request,'Rollback timeline':data.rollback?.request?.timeline ?? [] };
    setGraph();
  }

  function showRollback(data) {
    const flow = data.rollback;
    const request = flow?.request;
    const target = request?.target ?? flow?.target;
    if (!flow?.configured && !request) {
      rollbackBody.append(element('p','Connect a trusted rollback CI workflow for this environment.'));
      return;
    }
    if (!target) {
      rollbackBody.append(element('p','No previous signed deployment can be selected as a rollback target.'));
      return;
    }
    rollbackBody.append(element('p','Environment · '+target.environment),
      element('p','Expected current artifact · '+target.currentArtifact),
      element('p','Restore commit · '+target.commit),element('p','Restore artifact · '+target.artifact));
    if (request) {
      rollbackBody.append(element('p','Request status · '+request.status));
      const timeline=element('ol');
      for(const event of request.timeline??[]) timeline.append(element('li',[event.stage,event.at,event.by].filter(Boolean).join(' · ')));
      rollbackBody.append(element('h4','Rollback timeline'),timeline);
    }
    const workflowLink = request?.runUrl || (request?.status === 'dispatch-unconfirmed' ? request.workflowUrl : null);
    if (request?.status === 'dispatch-unconfirmed') {
      rollbackBody.append(element('p', 'CI did not confirm dispatch. Look for request ' + request.id + ' before retrying.'));
    }
    if (workflowLink) {
      const link = element('a', request.runUrl ? 'Open rollback run' : 'Check configured rollback workflow');
      link.href=workflowLink;
      link.target='_blank';
      link.rel='noopener noreferrer';
      rollbackBody.append(link);
    }
    function action(text, name, payload, confirmation) {
      const button = element('button',text);
      button.type='button';
      const feedback=element('p');
      feedback.setAttribute('role','status');
      let confirmed=false;
      button.onclick=async event=>{
        if (event.isTrusted!==true || button.disabled || refresh.disabled || !active())return;
        if(confirmation && !confirmed) {
          confirmed=true;
          button.textContent='Confirm and dispatch rollback';
          feedback.textContent='Confirm the environment and exact restore digest above.';
          return;
        }
        button.disabled=refresh.disabled=liveCheck.disabled=environment.disabled=true;
        try {
          await invoke(name,{...(issueKey?{issueKey}:{}),environment:data.environment,...payload});
          if(active())await load(Boolean(data.live));
        } catch {
          feedback.textContent='Action unavailable. Check Jira permissions, approval policy and evidence, then refresh.';
          button.textContent=text;
          confirmed=false;
        } finally {
          button.disabled=refresh.disabled=liveCheck.disabled=false;
          environment.disabled=!environment.options.length;
        }
      };
      rollbackBody.append(button,feedback);
    }
    if (request?.status === 'requested') {
      action('Approve rollback','approveCloudRollback',{requestId:request.id},true);
      action('Cancel request','cancelCloudRollback',{requestId:request.id});
    } else if ((!request || ['verified','cancelled','dispatch-rejected'].includes(request.status)) && flow.target) {
      if (request) rollbackBody.append(element('p','Next eligible restore artifact · '+flow.target.artifact));
      action('Request rollback','requestCloudRollback',{receipt:flow.target.receipt});
    }
  }

  async function load(live = false, chosen = environment.value, health = false) {
    refresh.disabled = liveCheck.disabled = environment.disabled = true;
    status.textContent = 'Reading deployment evidence…';
    recoveryAction.hidden=true;
    clear();
    try {
      const data = await invoke('getCloudReview', { ...(issueKey ? { issueKey } : {}), ...(chosen ? { environment: chosen } : {}), ...(live ? { live: true } : {}), ...(health ? {health:true} : {}) });
      if (!active()) return;
      show(data);
      const action=cloudReviewAction(data);
      nextDetail.textContent=action.detail;
      liveCheck.textContent=action.label;
      liveCheck.onclick=()=> {
        if(action.kind==='connect') return setup.openSetup();
        if(action.kind==='choose') return environment.focus();
        if(action.kind==='credentials') return setup.openSetup(data.environment,true);
        return load(true);
      };
      if (!next.contains(liveCheck)) next.append(liveCheck);
      const coverage=data.partial ? 'History is partial. Manual comparison is unavailable.' : '';
      status.textContent = coverage;
      if(data.live?.status==='unavailable') {
        status.textContent=[data.live.diagnostic?.message || data.live.reason || 'Live deployment evidence is unavailable.',coverage].filter(Boolean).join(' ');
        if(data.live.accessDenied) offerFix('Update credentials',()=>setup.openSetup(data.environment,true));
        else if(data.environment) offerFix('Check connection setup',()=>setup.openSetup(data.environment));
      }
    } catch {
      if (active()) {
        nextDetail.textContent='Deployment evidence could not be loaded.';
        liveCheck.remove();
        status.textContent='Check Jira access and retry.';
        offerFix('Retry deployment check',()=>load(live,chosen,health));
      }
    } finally {
      refresh.disabled = liveCheck.disabled = false;
      environment.disabled = !environment.options.length;
    }
  }
  refresh.onclick = environment.onchange = () => load();
  void load();
}
