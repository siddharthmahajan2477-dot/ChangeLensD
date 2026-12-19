import { mountDemoSample } from './demo-sample.js';
import { featuredStatus, featureStatusLabels } from '../config/feature-status.js';
import { currentCriterion } from '../release/proof-status.js';
import { setDisplayText, checkTitle } from './display-values.js';
import { capabilityLimits } from './capability-limits.js';
import {mountGitHubAppSetup} from './github-app-ui.js';
import {approvePactOrigin} from './cloud-egress.js';
import {customerCloudEndpoint} from '../release/customer-cloud.js';
import {mountAutomationSettings} from '../config/automation-ui.js';
import {mountChangeReview} from './change-review.js';
import {reportButtons} from './report-download.js';
import {mapFeatures} from './diagram-catalog.js';
import { tasksForIssue } from './issue-tasks.js';
import {criterionWarning} from '../bitbucket/pr-warnings.js';
import { mountReleaseSetup } from '../release/ui.js';
import { taskGroups } from './task-groups.js';
import { summaryAction } from './change-status-summary.js';
import { mountCloudConnections } from './cloud-connections-ui.js';
import { mountCloudReview } from './cloud-review-ui.js';
import { mountAiConnections } from './ai-connections-ui.js';
import { reportPresentation } from './report-presentation.js';

function node(tag, text) {
  const item = document.createElement(tag);
  if (text) setDisplayText(item,text);
  return item;
}
function button(text, click) {
  const item = node('button', text);
  item.type = 'button';
  item.className = 'workspace-secondary';
  item.addEventListener('click', click);
  return item;
}
const integrations = [
  ['Bitbucket Cloud', 'Authorize repository access', 'Bitbucket Cloud Pull Request Lookup', 'bitbucketAuthorized'],
  ['GitHub Actions', 'Configure GitHub release evidence', 'Guided Release Readiness Setup', 'github'],
  ['Bitbucket Pipelines and Passport', 'Configure project release policy', 'Guided Release Readiness Setup', 'policy'],
  ['Email to Jira ticket (Postmark)', 'Receive mail at an intake address and create Jira issues', 'Email Intake Recovery', 'mail'],
  ['Confluence', 'Open page reader', 'Confluence Page Reader'],
  ['Teamwork Graph', 'Look up linked pull requests', 'Teamwork Graph Pull Request Lookup'],
  ['Rovo', 'Open assistant guide', 'Rovo ChangeLens Assistant'],
  ['Atlassian MCP', 'Open client instructions', 'Atlassian MCP Tools'],
  ['Pact', 'Review compatibility evidence', 'Pact Consumer Compatibility', 'pact'],
  ['Argo', 'Review rollout evidence', 'Argo Canary Verification', 'rollout'],
  ['Optional CRM', 'Manage project CRM', 'Optional CRM'],
  ['Forge LLM', 'Open release brief', 'Forge LLM release brief', 'llm']
];
const setupSteps = {
  'Bitbucket Cloud': 'A deployment admin configures the Bitbucket OAuth consumer with repository, PR and Pipelines read access. Save the repository in Project release policy below, then authorize your account during the access check.',
  'GitHub Actions': 'Save the GitHub Actions release policy, then verify a GitHub App owned by your team. Jira project users may see release evidence for the configured repository.',
  'Bitbucket Pipelines and Passport': 'Set the branch, pipeline, required test step and evidence age in Project release policy. For Passport, enable artifact binding and enter the three public signing keys there. Keep private keys in the CI environment.',
  'Email to Jira ticket (Postmark)': 'Choose a Jira issue type and allowed senders, then add the generated webhook to your Postmark inbound stream. Send a test email and check its Jira receipt.',
  'Confluence': 'Enter the numeric ID of a page you can read with this Atlassian account.',
  'Teamwork Graph': 'Select an issue linked to a PR indexed by the site. Run the lookup with your own Jira permissions.',
  'Rovo': 'Select ChangeLens Assistant in Ask Rovo. Use the issue below to check the shared Jira action, then ask the assistant to summarize the same issue.',
  'Atlassian MCP': 'In your authorized Atlassian MCP client, enable ChangeLens Context and select Read change issue context. Check the shared Jira action here, then call the tool with the same issue key in your client.',
  'Pact': 'Enter your Pact Broker origin, Pacticipant and read-only token. Authorize broker access, then save a Pact mode and environment in the release policy.',
  'Argo': 'Enter the rollout public key under Passport in Project release policy. Configure the signed rollout sender and trusted run origin in the deployment environment. Select an issue to inspect its received rollout evidence.',
  'Optional CRM': 'A project administrator can enable CRM after confirming who can read customer records.',
  'Forge LLM': 'A deployment admin enables Forge model access and sets CL_LLM_ENABLED=true for this environment. Choose an issue and explicitly request one model call to verify the release brief.'
};
const issueChecks = new Set(['Teamwork Graph','Rovo','Atlassian MCP','Pact','Argo','Forge LLM']);
export function mountWorkHome({hero, surface, invoke, openFeature, openIssue, mountReports, onArea}) {
  const home = node('section');
  home.className = 'cl-work-home';
  const nav = node('nav');
  nav.setAttribute('aria-label','Workspace destinations');
  const body = node('div');
  function addFeatureStatus(control, name) {
    const status = featuredStatus(name);
    if (!status) return;
    const chip = node('small', featureStatusLabels[status]);
    chip.className = 'cl-feature-status ' + status;
    control.append(chip);
  }
  const areas = node('nav');
  areas.className = 'cl-home-areas';
  areas.setAttribute('aria-label', 'ChangeLens home');
  const reports = node('details');
  reports.className = 'cl-home-reports';
  const reportAnchor = node('div');
  reportAnchor.hidden = true;
  reports.append(node('summary', 'Workspace reports'), reportAnchor);
  mountReports(reportAnchor);
  const limits = button('What ChangeLens can and cannot do', () => chooseArea('limits'));
  const provenance = invoke('getDeployProvenance').catch(() => null);
  const guide = node('details');
  guide.className = 'cl-quickstart';
  const start = node('summary', 'Start here');
  const steps = node('ol');
  const sampleStep = node('li');
  mountDemoSample(document, sampleStep);
  steps.append(sampleStep);
  const stepStatus = node('p');
  stepStatus.setAttribute('role', 'status');
  for (const [label, run] of [
    ['Pick a Jira issue', () => {
      destination = 'Today';
      chooseArea('workspace');
      body.querySelector('select, h2')?.scrollIntoView({block: 'nearest'});
    }],
    ['Save release target', () => openIssueFeature('Release Readiness Dashboard', stepStatus)],
    ['Load release readiness', () => openIssueFeature('Release Readiness Dashboard', stepStatus)],
    ['Approve', () => openIssueFeature('Release Approval Snapshots', stepStatus)]
  ]) {
    const step = node('li');
    step.append(button(label, run));
    steps.append(step);
  }
  guide.append(start, steps, stepStatus);
  home.append(guide, areas, limits, nav, body, reports);
  hero.after(home);
  let taskMode = false, mine = false;
  let taskPages = [null];
  let destination, generation = 0, selected = '';
  const tabs = new Map();
  const areaButtons = new Map([['limits', limits]]);

  async function openIssueFeature(feature, status) {
    try {
      if (surface === 'issue') return openFeature(feature);
      if (selected) return await openIssue(selected, feature);
      status.textContent = 'Choose a Jira issue in Today first.';
    } catch {
      status.textContent = 'Could not open that issue. Check Jira access and retry.';
    }
  }

  function chooseArea(area,cloudSetup) {
    ++generation;
    areaButtons.forEach((control, id) => control.setAttribute('aria-pressed', String(id === area)));
    nav.hidden = reports.hidden = area !== 'workspace';
    onArea(area);
    limits.hidden = area === 'landing';
    if (area === 'landing') return;
    if (area === 'limits') {
      const heading = node('h2', 'What ChangeLens can and cannot do');
      heading.tabIndex = -1;
      const list = node('ul');
      list.append(...capabilityLimits.map(line => node('li', line)));
      const diagnostics = node('details');
      diagnostics.append(node('summary', 'Deployment diagnostics'));
      body.replaceChildren(heading, list, diagnostics, button('Back to Workspace', () => chooseArea('workspace')));
      void provenance.then(record => {
        diagnostics.append(node('p', record ? 'Version ' + record.version + ' · ' + record.environment :
          'Deployment provenance unavailable.'));
        if (record) diagnostics.append(node('p', record.deployedAt ?
          'Deployed ' + record.deployedAt : 'Deployment timestamp unavailable.'));
      });
      heading.focus();
      return;
    }
    if (area === 'workspace') {
      if (!cloudSetup?.skipDestination) return choose(destination || 'Today');
      return;
    }
    const status = node('p');
    status.setAttribute('role', 'status');
    if (area === 'cloud') {
      const checklist = node('div');
      checklist.className = 'cl-home-actions';
      checklist.append(
        button('Open release review', () => openIssueFeature('Release Readiness Dashboard', status)),
        button('View deployment records', () => openIssueFeature('Signed Deployment and Rollback Records', status)),
        button('Release policy and CI connections', () => openFeature('Guided Release Readiness Setup'))
      );
      body.replaceChildren(node('h2', 'Deployment & Recovery (Cloud)'));
      if (selected) body.append(node('p', 'Current issue · ' + selected));
      const cloudTools = node('details');
      cloudTools.append(node('summary', 'Release and deployment tools'), checklist);
      body.append(cloudTools, status);
      const version = generation;
      if (surface === 'issue' || selected) {
        const review = node('details');
        const content = node('section');
        review.append(node('summary', 'Deployment evidence and recovery'), content);
        mountCloudReview(content, invoke, {
          issueKey: surface === 'project' ? selected : undefined, active: () => version === generation,
          cloudSetup: { open:true, ...cloudSetup }, connectionHost:body,
          openReleaseReview: () => openIssueFeature('Release Readiness Dashboard', status)
        });
        body.append(review);
      } else {
        mountCloudConnections(body,invoke,() => {},{ open:true, ...cloudSetup });
        checklist.append(button('Choose a Jira issue in Today', () => { destination = 'Today'; chooseArea('workspace'); }));
      }
      return;
    }
    body.replaceChildren(node('h2', 'AI Connections'));
    const version = generation;
    mountAiConnections(body,invoke,{
      issueKey:surface==='project' ? selected || undefined : undefined,
      hasIssue:surface==='issue' || Boolean(selected),
      active:()=>version===generation,
      chooseIssue:()=>{destination='Today';chooseArea('workspace');}
    });
  }

  for (const [id, title, description] of [
    ['workspace', 'ChangeLens Workspace', 'Jira changes, next actions and evidence'],
    ['cloud', 'Deployment & Recovery (Cloud)', 'Release approvals and deployment records'],
    ['ai', 'AI Connections', 'Connect an external MCP client and review AI actions']
  ]) {
    const control = button('', () => chooseArea(id));
    control.append(node('strong', title), node('span', description));
    addFeatureStatus(control, title);
    areaButtons.set(id, control);
    areas.append(control);
  }

  function workflowPage(group, issueKey, back) {
    ++generation;
    body.replaceChildren(button('Back',back),node('h2',group.title));
    if (issueKey) body.append(node('p',issueKey));
    for (const feature of group.features) {
      if (mapFeatures.get(feature)?.status === 'internal') continue;
      body.append(button(feature,async()=>{
        try {
          if(surface==='project' && issueKey && mapFeatures.get(feature)?.issue) await openIssue(issueKey,feature);
          else openFeature(feature);
        } catch {body.append(node('p','Could not open the selected workflow.'));}
      }));
    }
  }
  function workflows(place, target) {
    for (const group of taskGroups.filter(group => group.destination === place)) {
      target.append(button(group.title,()=>workflowPage(group,selected,()=>choose(place))));
    }
  }
  function choose(place) {
    const version = ++generation;
    destination = place;
    tabs.forEach((tab, key) => tab.setAttribute('aria-pressed', String(key === place)));
    body.replaceChildren(node('h2', place));
    if (place === 'Connections') void connections(version);
    else if (place === 'Automation') mountAutomationSettings(body,invoke);
    else if (place === 'Today') void today(version);
    else workflows(place,body);
  }
  function nextAction(container,label,detail,run) {
    const section=node('section');
    section.className='cl-home-next-action';
    const primary=button(label,run);
    primary.classList.add('cl-next-primary');
    section.append(node('h3','Next action'),node('p',detail),primary);
    container.append(section);
  }

  async function today(version) {
    const panel = node('section');
    const proof = node('div');
    proof.setAttribute('aria-live','polite');
    const guide = node('details');
    guide.append(node('summary','Walk through your first change'));
    const steps = node('ol');
    const addStep = (text, label, fn) => {
      const row = node('li',text);
      if (label) row.append(' ',button(label,fn));
      steps.append(row);
    };
    if (surface === 'project') addStep('Start with a real Jira issue. Choose one below or create a change.', 'Report a change',()=>openFeature('Jira Change Reporting'));
    addStep('Write one observable acceptance criterion and link the team-owned test.',surface === 'issue' ? 'Open checklist' : null,()=>openFeature('Saved Review Checklists'));
    addStep('Review the verdict below. Follow its next action to inspect missing evidence or open the matching run.');
    addStep('When the candidate is verified, review the release and its artifact before communicating the outcome.');
    guide.append(steps,button('Set up evidence sources',()=>choose('Connections')));
    const toggleTasks = () => { taskMode = !taskMode; choose('Today'); };
    body.append(button(taskMode ? 'Back to Today' : 'Open task list', toggleTasks));
    if (taskMode) body.append(node('h3','Task list'),panel);
    else {
      body.append(panel, guide);
      const shortcuts = node('details');
      shortcuts.append(node('summary', 'More workflows'));
      workflows('Today', shortcuts);
      body.append(shortcuts);
    }
    let request = 0;
    async function load() {
      const id = ++request;
      proof.replaceChildren(node('p','Loading criteria…'));
      try {
        const [received, context] = await Promise.all([
          invoke('getTodayCriteria', selected && surface === 'project' ? {issueKey:selected} : {}),
          (surface === 'issue' ? invoke('getIssueContext') :
            invoke('lookupReportedIssue', { issueKey: selected }).then(result => result.issue)).catch(() => null)
        ]);
        if (version !== generation || request !== id) return;
        const data = { ...received, criteria:received.criteria.map(criterion => currentCriterion(criterion, received.maxAgeHours)) };
        const issue = context?.key === data.issueKey ? context : null;
        if (surface === 'issue') selected = data.issueKey;
        proof.replaceChildren(node('h3', [data.issueKey, issue?.summary].filter(Boolean).join(' · ')));
        if(data.notification) proof.append(node('p','Jira notification: '+data.notification));
        const route = (feature) => surface === 'issue' ? openFeature(feature) : openIssue(data.issueKey,feature).catch(() => proof.append(node('p','Could not open the Jira issue.')));
        if (taskMode) {
          const release = await invoke('getTaskRelease',surface==='project'?{issueKey:data.issueKey}:{}).catch(()=>null);
          if(version!==generation || request!==id)return;
          const tasks = tasksForIssue(data,release);
          if(release?.unavailable?.length) proof.append(node('p','Evidence unavailable · '+release.unavailable.join(', ')));
          if (!release) proof.append(node('p','Release evidence unavailable.'));
          const partial = !release || release.unavailable?.length || !['found','none'].includes(data.status);
          proof.append(node('p', (partial ? 'Partial task coverage · ' : '') +
            tasks.filter(task=>task.complete).length+' of '+tasks.length+' shown tasks complete'));
          const pending=tasks.find(task=>!task.complete);
          const openTask=task=>surface==='project' && mapFeatures.get(task.feature)?.project &&
            !mapFeatures.get(task.feature)?.issue ? openFeature(task.feature) : route(task.feature);
          if(pending) nextAction(proof,'Review blocked check',checkTitle(pending.title),()=>openTask(pending));
          for (const task of tasks) {
            const row = node('article');
            row.append(node('strong', checkTitle(task.title)),
              node('p', (task.complete ? 'Complete' : 'Incomplete') + ' · ' + task.detail),button('Open task',()=>surface==='project' && mapFeatures.get(task.feature)?.project && !mapFeatures.get(task.feature)?.issue ? openFeature(task.feature) : route(task.feature)));
            proof.append(row);
          }
          const label=node('label','Open workflow ');
          const picker=node('select');
          for(const group of taskGroups) picker.add(new Option(group.title,group.title));
          label.append(picker);
          proof.append(label,button('Open workflow',()=>{
            const group=taskGroups.find(item=>item.title===picker.value);
            workflowPage(group,data.issueKey,()=>choose('Today'));
          }));
          return;
        }
        const action = summaryAction(data);
        const overview = node('dl');
        overview.className = 'cl-home-snapshot';
        const verified = data.criteria.filter(check => check.verdict === 'Verified').length;
        for (const [term, value] of [
          ['Current situation', issue ? [issue.status, issue.assignee].filter(Boolean).join(' · ') || 'Issue status unavailable' : 'Issue status unavailable'],
          ['Current evidence', data.status === 'found' && data.criteria.length
            ? verified + ' of ' + data.criteria.length + ' criteria verified' : 'No verified criteria available']
        ]) overview.append(node('dt', term), node('dd', value));
        nextAction(proof,action.label,action.detail,()=>route(action.feature));
        const nextActions = node('div');
        nextActions.className = 'cl-home-actions';
        nextActions.append(button('Check deployment', () => chooseArea('cloud')));
        proof.append(overview, nextActions);

        const activity = node('details');
        activity.append(node('summary', 'Changes done'));
        const completed = data.criteria.filter(check => check.verdict === 'Verified');
        for (const check of completed) activity.append(node('p', checkTitle(check.name) + ' · Verified'));
        if (!completed.length) activity.append(node('p', 'No verified criteria in this review.'));
        activity.append(button('Open Jira change history', () => route('Jira Change Timeline')));
        proof.append(activity);
        const evidence = node('details');
        evidence.append(node('summary', 'Acceptance criteria and proof'));
        reportButtons(evidence,'ChangeLens issue '+data.issueKey,()=>data,reportPresentation('workspace'));
        if (!data.criteria.length) evidence.append(node('p', action.detail));
        const warningsPanels=[];
        for (const receipt of data.criteria) {
          const card = node('article');
          card.append(node('h4',checkTitle(receipt.name)),node('strong',receipt.verdict),node('p',receipt.reason));
          const {nextAction:label,feature,warningSummary} = receipt;
          card.append(node('p',warningSummary==='unavailable'?'PR warning summary unavailable.':warningSummary.fileWarnings+' file warnings across '+warningSummary.checkedPRs+' checked PR(s).'+(warningSummary.incomplete?' Partial coverage.':'')));
          card.append(button(surface === 'issue' ? label : label + ' in Jira issue',()=>route(feature)));
          if (receipt.source) {
            card.append(button('Open matching CI run',async()=>{
              try { const {router}=await import('@forge/bridge'); await router.open(receipt.source); }
              catch { card.append(node('p','Could not open the original run.')); }
            }));
          }
          const linked = criterionWarning(receipt.verdict);
          if (linked) card.append(node('p',linked.label+' · '+linked.reason+' '+linked.next));
          const warnings = node('div');
          warningsPanels.push(warnings);
          card.append(warnings);
          evidence.append(card);
        }
        if (warningsPanels.length) {
          const scan=button('Show linked PR warning signs',async()=>{
            scan.disabled=true;
            for(const panel of warningsPanels) panel.replaceChildren(node('p','Reading linked PR diffs…'));
            try {
              const results=data.scanner;
              if(version!==generation || request!==id)return;
              for(const panel of warningsPanels){
                panel.replaceChildren(node('h5','Linked PR checks · issue-wide context'));
                if(results.notice)panel.append(node('p',(results.rows.length?'':'Diff unavailable · ')+results.notice));
                if(!results.rows.length)panel.append(node('p','Link a Bitbucket PR to this issue and check access.'));
                for(const row of results.rows){
                  panel.append(node('strong',row.link));
                  if(row.review) panel.append(node('p',row.review.title+' · '+row.review.state+' · '+(row.review.commit || 'Unknown commit')),
                    node('p','Approvals: '+(row.review.approvals ?? 'Unknown')+' · Changes requested: '+(row.review.changesRequested ?? 'Unknown')));
                  if(row.status==='Diff unavailable')panel.append(node('p',row.status+' · '+row.reason+' '+row.next));
                  else if(!row.warnings.length)panel.append(node('p','None of these 3 checks fired (test removal, skip markers, test/source co-edit).'));
                  else for(const warn of row.warnings)panel.append(node('p',warn.label+' · '+warn.path+' · '+warn.reason+' '+warn.next));
                }
              }
            }catch{for(const panel of warningsPanels)panel.replaceChildren(node('p','Diff unavailable · Check Jira and Bitbucket access, then retry.'));}
            finally{scan.disabled=false;}
          });
          evidence.insertBefore(scan,evidence.querySelector('article'));
        }
        if (data.commit) evidence.append(node('small','Candidate commit · '+data.commit));
        proof.append(evidence);
      } catch {
        if (version === generation && request === id) proof.replaceChildren(node('p','Criteria unavailable. Check issue access and retry.'),button('Retry criteria',load));
      }
    }
    if (surface === 'project') {
      panel.append(node('p','Loading recent Jira changes…'));
      try {
        const page = taskMode ? await invoke('getTaskIssues',{mine,cursor:taskPages.at(-1)}) : await invoke('getRecentIssues');
        const {issues}=page;
        if (version !== generation) return;
        panel.replaceChildren();
        if(taskMode){
          const filters=node('nav');
          filters.setAttribute('aria-label','Filter task issues');
          for(const [title,value] of [['My tasks',true],['All tasks',false]]){
            const filter=button(title,()=>{mine=value;taskPages=[null];choose('Today');});
            filter.setAttribute('aria-pressed',String(mine===value));
            filters.append(filter);
          }
          const previous=button('Previous',()=>{taskPages.pop();choose('Today');});
          previous.disabled=taskPages.length===1;
          const next=button('Next',()=>{taskPages.push(page.next);choose('Today');});
          next.disabled=!page.next;
          filters.append(previous,node('span','Page '+taskPages.length),next);
          panel.append(filters);
        }
        if (!issues.length) {
          selected='';
          nextAction(panel,'Report a change','No Jira changes are visible in this project yet.',()=>openFeature('Jira Change Reporting'));
          return;
        }
        const label=node('label','Review a recent issue'), select=node('select');
        for(const issue of issues) select.add(new Option(issue.key+' · '+issue.summary,issue.key));
        if(issues.some(issue=>issue.key===selected)) select.value=selected;
        selected=select.value;
        select.onchange=()=>{selected=select.value;void load();};
        label.append(select);panel.append(label);
      } catch {
        if(version===generation) panel.replaceChildren(node('p','Recent issues unavailable.'),button('Retry',()=>choose('Today')));
        return;
      }
    }
    if (taskMode) {
      const refreshOnReturn = () => {
        if (generation !== version || !panel.isConnected) window.removeEventListener('focus',refreshOnReturn);
        else void load();
      };
      window.addEventListener('focus',refreshOnReturn);
    }
    panel.append(button(taskMode ? 'Refresh task evidence' : 'Refresh criteria',load),proof);
    await load();
  }
  async function connections(version, activeName, embedded = false) {
    const grid=node('div');
    grid.className='cl-connection-grid';
    if (!embedded) body.append(button(activeName ? 'Back to connections' : 'Refresh settings',()=>choose('Connections')));
    body.append(grid);
    const policy = node('details');
    policy.append(node('summary','Configure project release policy'));
    const anchor = node('div');
    policy.append(anchor);
    if (!activeName || ['Bitbucket Cloud','Bitbucket Pipelines and Passport','GitHub Actions','Pact','Argo'].includes(activeName)) body.insertBefore(policy,grid);
    let mounted = false;
    policy.addEventListener('toggle',()=>{
      if (policy.open && !mounted) { mounted=true; mountReleaseSetup(anchor,invoke,{embedded:true}); }
    });
    const state = await invoke('getConnectionSettings').catch(()=>null);
    if(version!==generation)return;
    if (!activeName) {
      const cloud = node('article');
      cloud.append(node('h3', 'Cloud deployments'),
        node('p', 'Connect or retest a workload and check live deployment evidence.'),
        button('Connect Cloud', () => chooseArea('cloud', { open: true })));
      grid.append(cloud);
      const mailbox = node('article');
      mailbox.append(
        node('h3', 'Connect an existing inbox'),
        node('p', 'Sign in to Gmail and choose a message to import into this project.'),
        button('Open Gmail setup', () => {
          body.replaceChildren(node('h2', 'Connect Gmail inbox'));
          void connections(++generation, 'Gmail');
        }),
        node('p', 'Yahoo Mail, Outlook and custom mailbox sign-in are unavailable.')
      );
      grid.append(mailbox);
    }
    if (activeName === 'Gmail') {
      const panel = node('article');
      const status = node('p');
      status.setAttribute('role', 'status');
      const form = node('form');
      const messages = node('select');
      const types = node('select');
      const messageLabel = node('label', 'Gmail message');
      const typeLabel = node('label', 'Jira issue type');
      messageLabel.append(messages);
      typeLabel.append(types);
      const submit = node('button', 'Create Jira ticket');
      submit.type = 'submit';
      form.append(messageLabel, typeLabel, submit);
      form.hidden = true;
      const connect = button('Connect Gmail and load inbox', async () => {
        connect.disabled = true;
        form.hidden = true;
        status.textContent = 'Opening Gmail authorization or reading the inbox…';
        try {
          const result = await invoke('listGmailMessages');
          messages.replaceChildren(new Option('Select a message', ''), ...result.messages.map(item => new Option(item.subject, item.id)));
          types.replaceChildren(...result.issueTypes.map(item => new Option(item.name, item.id)));
          messages.required = true;
          types.required = true;
          form.hidden = !result.messages.length || !result.issueTypes.length;
          status.textContent = !result.messages.length ? 'Connected to ' + result.mailbox + '. The inbox is empty.' :
            !result.issueTypes.length ? 'Connected, but this project has no supported issue type.' :
            'Connected to ' + result.mailbox + '. Choose one recent inbox message.';
        } catch (error) { status.textContent = error.message || 'Could not open Gmail.'; }
        finally { connect.disabled = false; }
      });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        submit.disabled = true;
        status.textContent = 'Checking for an existing ticket…';
        try {
          const result = await invoke('createIssueFromGmail', { messageId: messages.value, issueTypeId: types.value });
          if (result.status === 'created' || result.status === 'duplicate') {
            status.textContent = result.status === 'created' ? 'Created ' + result.issueKey + '.' :
              result.issueKey ? 'Already imported as ' + result.issueKey + '.' : 'This email was already imported.';
            if (result.issueKey) status.append(' ', button('Open Jira ticket', () => openIssue(result.issueKey)));
          } else {
            status.textContent = {
              'plain-text-unavailable': 'This message has no supported plain-text body.',
              'jira-rejected': 'Jira rejected the ticket. Check create permissions and required fields.',
              pending: 'Ticket creation is unconfirmed. Retry this message to check its existing Jira record.',
              invalid: 'The message or Jira issue type is unavailable. Reload the inbox.'
            }[result.status] ?? 'Could not import this message.';
          }
        } catch (error) { status.textContent = error.message || 'Could not import this message.'; }
        finally { submit.disabled = false; }
      });
      panel.append(node('h3', 'Import one Gmail message'), connect, status, form);
      grid.append(panel);
    }
    for(const [name,,feature,field] of integrations) {
      if (mapFeatures.get(feature)?.status === 'internal') continue;
      const card=node('article'), status=node('p',field ? (state ? (state[field] ? 'Configured' : 'Setup required') : 'Settings unavailable') : 'Verification pending');
      status.setAttribute('role','status');
      const fix=node('div');
      fix.className='cl-inline-feedback';
      fix.append(status);
      function recovery(label,run) {
        fix.replaceChildren(status,button(label,run));
      }
      card.append(node('h3',name),fix);
      if (!activeName) {
        card.append(button('Open setup',()=>{
          body.replaceChildren(node('h2',name));
          void connections(++generation,name);
        }));
        grid.append(card);
        continue;
      }
      if (name!==activeName) continue;
      const setup=node('details');
      setup.open=!embedded;
      setup.append(node('summary','Setup and verification'),node('p',setupSteps[name]));
      card.append(setup);
      if (['Bitbucket Cloud','Bitbucket Pipelines and Passport','GitHub Actions','Pact','Argo'].includes(name)) {
        setup.append(button('Edit project policy',()=>{policy.open=true;policy.querySelector('summary').focus();}));
      }
      if (name === 'GitHub Actions') {
        const controls = node('div');
        setup.append(controls);
        void mountGitHubAppSetup(controls, status, invoke);
      }
      if (name === 'Pact') {
        const pact = name === 'Pact';
        const form = node('form');
        const provider = node('input');
        const broker = node('input');
        if (pact) {
          broker.type = 'url';
          broker.required = true;
          broker.maxLength = 260;
          const brokerLabel = node('label', 'Pact Broker origin');
          brokerLabel.append(broker);
          form.append(brokerLabel);
          provider.required = true;
          provider.maxLength = 100;
          const providerLabel = node('label', 'Pacticipant name');
          providerLabel.append(provider);
          form.append(providerLabel);
        }
        const token = node('input');
        token.type = 'password';
        token.autocomplete = 'off';
        token.required = true;
        token.maxLength = 512;
        const tokenLabel = node('label', pact ? 'Read-only Pact Broker token' : 'Fine-grained GitHub repository token');
        tokenLabel.append(token);
        const submit = node('button', 'Verify and save connection');
        submit.type = 'submit';
        form.append(tokenLabel, submit);
        form.addEventListener('submit', async event => {
          event.preventDefault();
          submit.disabled = true;
          const origin = pact ? customerCloudEndpoint(broker.value)?.origin : null;
          if (pact && !origin) {
            submit.disabled = false;
            status.textContent = 'Enter a public HTTPS origin for your Pact Broker.';
            broker.focus();
            return;
          }
          const credential = token.value.trim();
          status.textContent = 'Checking access with the provider…';
          try {
            if (pact) await approvePactOrigin(origin);
            token.value = '';
            const result = await invoke(pact ? 'savePactCredential' : 'saveGitHubCredential',
              { token: credential, ...(pact ? { origin, provider: provider.value.trim() } : {}) });
            status.textContent = result.message;
          } catch {
            status.textContent = 'Could not save the connection. Confirm project administrator access and retry.';
          } finally {
            submit.disabled = false;
          }
        });
        setup.append(form);
      }
      if (name === 'Argo') {
        const endpoint = node('div');
        const show = button('Get signed rollout endpoint', async () => {
          show.disabled = true;
          endpoint.replaceChildren();
          try {
            const result = await invoke('getArgoConnectionSetup');
            status.textContent = result.message;
            if (result.url) {
              const label = node('label', 'Signed rollout webhook URL');
              const url = node('input');
              url.type = 'url';
              url.readOnly = true;
              url.value = result.url;
              label.append(url);
              endpoint.append(label);
            }
          } catch {
            status.textContent = 'Could not read rollout setup. Confirm project administrator access.';
          } finally {
            show.disabled = false;
          }
        });
        setup.append(show, endpoint);
      }
      if (issueChecks.has(name)) {
        const input=node('input');
        if(surface==='project'){
          const issueLabel=node('label','Issue key in this project');
          input.value=selected;input.maxLength=64;issueLabel.append(input);setup.append(issueLabel);
        }
        const verify=button(name==='Forge LLM' ? 'Verify with one model call' : 'Check '+name,async()=>{
          const issueKey=input.value.trim().toUpperCase();
          if(surface==='project' && !/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(issueKey)){status.textContent='Enter a Jira issue key from this project.';input.focus();return;}
          verify.disabled=input.disabled=true;status.textContent='Checking…';
          try {const result=await invoke('verifyConnectionIssue',{provider:name,...(surface==='project'?{issueKey}:{})});status.textContent=result.message;}
          catch {status.textContent='Check unavailable. Review issue access and setup, then retry.';}
          finally {verify.disabled=input.disabled=false;}
        });
        setup.append(verify);
      }
      if(name==='Optional CRM') {
        const controls=node('div');
        const check=button('Load project CRM settings',async()=>{
          check.disabled=true;controls.replaceChildren();
          try {
            const result=await invoke('jiraCrm',{action:'overview'});
            if(result.status!=='ok') throw Error();
            syncCrm(result.enabled);
            status.textContent=result.enabled?'CRM enabled for this project.':'CRM disabled for this project.';
            if (result.canManage && surface==='project') {
              const confirm=node('label');
              const box=node('input');box.type='checkbox';
              confirm.append(box,result.enabled?'Hide project CRM and preserve its records.':'People who can browse this project may read CRM records.');
              const save=button(result.enabled?'Disable CRM':'Enable CRM',async()=>{
                if(!box.checked)return;
                save.disabled=box.disabled=check.disabled=true;
                try {
                  const saved=await invoke('jiraCrm',{action:'configure',enabled:!result.enabled,confirmAudience:box.checked,revision:result.revision});
                  if(saved.status!=='saved'){status.textContent=saved.message || 'Refresh project CRM settings and retry.';return;}
                  syncCrm(saved.enabled);status.textContent=saved.enabled?'CRM enabled.':'CRM disabled.';
                } catch {status.textContent='Could not confirm the change. Reload project CRM settings.';}
                finally {controls.replaceChildren();check.disabled=false;}
              });
              save.disabled=true;box.onchange=()=>{save.disabled=!box.checked;};controls.append(confirm,save);
            } else if(result.canManage) controls.append(node('p','Open Connections on the project page to change this setting.'));
          } catch {status.textContent='CRM settings unavailable.';}
          finally {check.disabled=false;}
        });
        setup.append(check,controls);
      }
      if (name==='Bitbucket Cloud') {
        const signIn=button('Sign in to Bitbucket',async()=>{
          signIn.disabled=true;
          try {
            const result=await invoke('authorizeBitbucket');
            status.textContent=result.message;
            if(result.status==='connected') fix.replaceChildren(status);
            else recovery('Open release policy',()=>{policy.open=true;policy.querySelector('summary').focus();});
          }
          catch {
            status.textContent='Bitbucket authorization did not complete.';
            recovery('Retry sign-in',()=>signIn.click());
          }
          finally {signIn.disabled=false;}
        });
        signIn.dataset.bitbucketSignin='';
        setup.append(signIn);
      }
      if(name==='Bitbucket Cloud'||name==='Bitbucket Pipelines and Passport'||name==='GitHub Actions') {
        const verify=button(name==='GitHub Actions'?'Test saved GitHub connection':'Check repository and pipeline access',async()=>{
          verify.disabled=true;
          try {
            const result=await invoke('checkReleaseConnection',{provider:name==='GitHub Actions'?'github':'bitbucket'});
            status.textContent=result.message+' · '+new Date().toLocaleTimeString();
            if(result.status==='connected') fix.replaceChildren(status);
            else if(name==='Bitbucket Cloud' && result.reason==='access-denied') {
              recovery('Sign in to Bitbucket',()=>setup.querySelector('[data-bitbucket-signin]')?.click());
            } else recovery('Open release policy',()=>{policy.open=true;policy.querySelector('summary').focus();});
          } catch {
            status.textContent='Connection check failed.';
            recovery('Retry connection check',()=>verify.click());
          }
          finally {verify.disabled=false;}
        });
        setup.append(verify);
      }
      if(name === 'Email to Jira ticket (Postmark)') {
        const form = node('form');
        form.className = 'cl-email-intake';
        const senderBlock = node('fieldset');
        const receiverBlock = node('fieldset');
        senderBlock.append(node('legend', 'Sender · From'));
        receiverBlock.append(node('legend', 'Receiver · To'));
        const senders = node('textarea');
        senders.required = true;
        senders.maxLength = 4096;
        senders.rows = 3;
        const senderLabel = node('label', 'Allowed sender emails (one per line or comma-separated)');
        senderLabel.append(senders);
        let defaultSender;
        const useDefault = button('Use my Atlassian email', () => {
          const entries = senders.value.split(/[\n,]/).map(value => value.trim()).filter(Boolean);
          if (!entries.some(email => email.toLowerCase() === defaultSender)) {
            senders.value = [...entries, defaultSender].join('\n');
          }
        });
        useDefault.hidden = true;
        const senderHint = node('small');
        senderBlock.append(senderLabel, useDefault, senderHint);
        const receiver = node('input');
        receiver.type = 'email';
        receiver.required = true;
        receiver.maxLength = 254;
        const receiverLabel = node('label', 'Postmark inbound email address');
        receiverLabel.append(receiver);
        const issueType = node('select');
        const typeLabel = node('label', 'Jira issue type');
        typeLabel.append(issueType);
        receiverBlock.append(receiverLabel, typeLabel, node('small', 'Use the inbound address shown in your Postmark message stream.'));
        const save = node('button', 'Save intake setup and show webhook');
        save.type = 'submit';
        save.disabled = true;
        const instructions = node('div');
        const savedAddress = node('div');
        function displayIntakeAddress(address) {
          savedAddress.replaceChildren();
          if (!address) return;
          const value = node('input');
          value.type = 'email';
          value.readOnly = true;
          value.value = address;
          const label = node('label', 'Send email to this intake address');
          label.append(value);
          const copy = button('Copy intake address', async () => {
            try {
              await navigator.clipboard.writeText(address);
              status.textContent = 'Intake address copied.';
            } catch {
              value.focus();
              value.select();
              status.textContent = 'Address selected. Copy it to your clipboard.';
            }
          });
          savedAddress.append(label, copy,
            node('p', 'Send a test email after the Postmark webhook is connected.'));
        }
        const routes = node('details');
        routes.open = true;
        routes.append(node('summary', 'Sender and receiver settings'), senderBlock, receiverBlock, save, instructions);
        form.append(savedAddress, routes);
        setup.append(form);
        void invoke('getEmailIntakeSetup').then(result => {
          issueType.append(...result.issueTypes.map(type => new Option(type.name, type.id)));
          if (result.savedIssueType) issueType.value = result.savedIssueType;
          defaultSender = result.defaultSender;
          useDefault.hidden = !defaultSender;
          if (defaultSender) {
            senderHint.textContent = 'Use the email on your signed-in Atlassian account, or enter another address.';
          } else {
            senderHint.textContent = 'Your Atlassian email is unavailable. Enter the address you send from.';
          }
          if (!senders.value) senders.value = result.allowedSenders?.split(',').join('\n') || defaultSender || '';
          if (!receiver.value) receiver.value = result.receiver ?? '';
          displayIntakeAddress(result.receiver);
          routes.open = !result.receiver;
          save.disabled = !issueType.value;
          status.textContent = result.configured && result.receiver ? 'Setup saved. Check for a Jira delivery receipt.' :
            'Enter the sender and receiver addresses to set up intake.';
        }).catch(() => { status.textContent = 'Intake setup unavailable. Check project administrator access.'; });
        issueType.addEventListener('change', () => { save.disabled = !issueType.value; });
        form.addEventListener('submit', async event => {
          event.preventDefault();
          save.disabled = true;
          instructions.replaceChildren();
          try {
            const result = await invoke('saveEmailIntakeSetup', {issueTypeId: issueType.value, allowedSenders: senders.value, receiver: receiver.value});
            displayIntakeAddress(receiver.value.trim().toLowerCase());
            status.textContent = 'Setup saved. Connect the webhook in Postmark and send a test email.';
            const url = new URL(result.url);
            url.username = result.username;
            url.password = result.secret;
            const field = node('label', 'Postmark inbound webhook URL (includes a private password)');
            const input = node('input');
            input.type = 'password';
            input.readOnly = true;
            input.value = url.href;
            field.append(input, button('Show webhook URL', event => {
              input.type = input.type === 'password' ? 'text' : 'password';
              event.currentTarget.textContent = input.type === 'password' ? 'Show webhook URL' : 'Hide webhook URL';
            }));
            instructions.append(node('p', 'Copy this URL into the inbound webhook field in Postmark. Then send a test email from an allowed address and check the Jira receipt.'), field);
          } catch (error) { status.textContent = error.message || 'Could not save intake settings.'; }
          finally { save.disabled = !issueType.value; }
        });
        const verify=button('Check intake receipts',async()=>{
          verify.disabled=true;
          try {const result=await invoke('getEmailRecovery');status.textContent=result.configured ? result.rows.length + ' visible intake receipts. Open Email Intake Recovery to see the Jira issues.' : 'Project email intake setup required.';}
          catch {status.textContent='Receipts unavailable. Check project admin access.';}
          finally {verify.disabled=false;}
        });
        setup.append(verify);
      }
      if(name==='Confluence'){
        setup.append(button('Pin a whiteboard decision', async () => {
          const name = 'Pin a Confluence whiteboard decision';
          if (surface !== 'project' || !selected) return openFeature(name);
          try { await openIssue(selected,name); }
          catch { status.textContent = 'Could not open the selected Jira issue.'; }
        }));
        const input=node('input');
        input.placeholder='Page ID';input.setAttribute('aria-label','Confluence page ID');
        const verify=button('Check page access',async()=>{
          const pageId=input.value.trim();
          if(!/^\d{1,20}$/.test(pageId)){status.textContent='Enter a numeric page ID.';return;}
          verify.disabled=input.disabled=true;
          try {
            const result=await invoke('getConfluencePage',{pageId});
            status.textContent=(result.status==='available'?'Verified page access · '+result.page.title:result.message)+' · '+new Date().toLocaleTimeString();
          } catch {status.textContent='Page access check failed.';}
          finally {verify.disabled=input.disabled=false;}
        });
        setup.append(input,verify);
      }
      grid.append(card);
    }
  }
  for(const place of ['Today','Changes','Releases','Customers','Connections','Automation']){
    const tab=button(place,()=>choose(place));
    addFeatureStatus(tab, place);
    if(place==='Customers')tab.hidden=true;
    tabs.set(place,tab);nav.append(tab);
  }
  nav.append(button('Review changes',()=>{
    const version=++generation;
    tabs.forEach(tab=>tab.setAttribute('aria-pressed','false'));
    void mountChangeReview({body,invoke,back:()=>choose(destination),current:()=>generation===version,node,button});
  }));
  const syncCrm = enabled => {
    tabs.get('Customers').hidden=!enabled;
    if(!enabled && destination==='Customers')choose('Today');
  };
  invoke('jiraCrm',{action:'overview'}).then(result=>syncCrm(result.enabled===true)).catch(()=>{});
  chooseArea(surface === 'project' ? 'landing' : 'workspace');
  function openConnection(action,back) {
    const target=action.target === 'Postmark email' ? 'Email to Jira ticket (Postmark)' : action.target;
    if (target==='cloud') chooseArea('cloud',{open:true,environment:action.environment});
    else if (target==='ai') chooseArea('ai');
    else if (target==='jira') {
      destination='Today';
      chooseArea('workspace');
    } else {
      chooseArea('workspace',{skipDestination:true});
      tabs.forEach((tab,key)=>tab.setAttribute('aria-pressed',String(key==='Connections')));
      destination='Connections';
      body.replaceChildren(node('h2',target));
      void connections(++generation,target);
    }
    const targetNode=body.querySelector('h2') ?? body;
    if (back) body.prepend(button('Back to Diagram',back));
    targetNode.tabIndex=-1;
    targetNode.focus({preventScroll:true});
    home.scrollIntoView({block:'start'});
  }

  return {syncCrm,openConnection};
}
