import {criterionWarning} from '../bitbucket/pr-warnings.js';
import { mountReleaseSetup } from '../release/ui.js';
import { taskGroups } from './task-groups.js';

function node(tag, text) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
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
  ['Bitbucket Cloud', 'Authorize repository access', 'Bitbucket Cloud Pull Request Lookup', 'oauthEnabled'],
  ['Bitbucket Pipelines and Passport', 'Configure project release policy', 'Guided Release Readiness Setup', 'policy'],
  ['Postmark email', 'Review intake and delivery records', 'Email Intake Recovery', 'mail'],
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
  'Bitbucket Pipelines and Passport': 'Set the branch, pipeline, required test step and evidence age in Project release policy. For Passport, enable artifact binding and enter the three public signing keys there. Keep private keys in the CI environment.',
  'Postmark email': 'The deployment admin binds the installation, project, allowed senders and issue type in Forge, sets encrypted webhook credentials, then connects the Postmark inbound stream. Use a real delivery receipt to confirm intake.',
  'Confluence': 'Enter the numeric ID of a page you can read with this Atlassian account.',
  'Teamwork Graph': 'Select an issue linked to a PR indexed by the site. Run the lookup with your own Jira permissions.',
  'Rovo': 'Select ChangeLens Assistant in Ask Rovo. Use the issue below to check the shared Jira action, then ask the assistant to summarize the same issue.',
  'Atlassian MCP': 'In your authorized Atlassian MCP client, enable ChangeLens Context and select Read change issue context. Check the shared Jira action here, then call the tool with the same issue key in your client.',
  'Pact': 'Allowlist the broker origin in Forge and configure the project-bound provider and encrypted read token. Select a Pact mode and environment in Project release policy, then check an issue with a saved release target.',
  'Argo': 'Enter the rollout public key under Passport in Project release policy. Configure the signed rollout sender and trusted run origin in the deployment environment. Select an issue to inspect its received rollout evidence.',
  'Optional CRM': 'A project administrator can enable CRM after confirming who can read customer records.',
  'Forge LLM': 'A deployment admin enables Forge model access and sets CL_LLM_ENABLED=true for this environment. Choose an issue and explicitly request one model call to verify the release brief.'
};
const issueChecks = new Set(['Teamwork Graph','Rovo','Atlassian MCP','Pact','Argo','Forge LLM']);
export function mountWorkHome({hero, surface, invoke, openFeature, openIssue}) {
  const home = node('section');
  home.className = 'cl-work-home';
  const nav = node('nav');
  nav.setAttribute('aria-label','Workspace destinations');
  const body = node('div');
  home.append(nav,body);
  hero.after(home);
  let destination, generation = 0, selected = '';
  const tabs = new Map();

  function workflows(place, target) {
    for (const group of taskGroups.filter(group => group.destination === place)) {
      const details = node('details');
      details.append(node('summary', group.title));
      for (const name of group.features) details.append(button(name, () => openFeature(name)));
      target.append(details);
    }
  }
  function choose(place) {
    const version = ++generation;
    destination = place;
    tabs.forEach((tab, key) => tab.setAttribute('aria-pressed', String(key === place)));
    body.replaceChildren(node('h2', place));
    if (place === 'Connections') void connections(version);
    else if (place === 'Today') void today(version);
    else workflows(place,body);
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
    body.append(guide,panel);
    workflows('Today',body);
    let request = 0;
    async function load() {
      const id = ++request;
      proof.replaceChildren(node('p','Loading criteria…'));
      try {
        const data = await invoke('getTodayCriteria',selected && surface === 'project' ? {issueKey:selected} : {});
        if (version !== generation || request !== id) return;
        proof.replaceChildren(node('h3',data.issueKey));
        const route = (feature) => surface === 'issue' ? openFeature(feature) : openIssue(data.issueKey,feature).catch(() => proof.append(node('p','Could not open the Jira issue.')));
        if (!data.criteria.length) {
          guide.open=true;
          proof.append(node('p',data.status === 'none' ? 'Save an acceptance checklist to begin reviewing this issue.' : 'Review the saved checklist before evaluating proof.'),
            button(surface === 'issue' ? 'Open checklist' : 'Open Jira issue',()=>route('Saved Review Checklists')));
        }
        const warningsPanels=[];
        for (const receipt of data.criteria) {
          const card = node('article');
          card.append(node('h4',receipt.name),node('strong',receipt.verdict),node('p',receipt.reason));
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
          proof.append(card);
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
                  if(row.status==='Diff unavailable')panel.append(node('p',row.status+' · '+row.reason+' '+row.next));
                  else if(!row.warnings.length)panel.append(node('p','None of these 3 checks fired (test removal, skip markers, test/source co-edit).'));
                  else for(const warn of row.warnings)panel.append(node('p',warn.label+' · '+warn.path+' · '+warn.reason+' '+warn.next));
                }
              }
            }catch{for(const panel of warningsPanels)panel.replaceChildren(node('p','Diff unavailable · Check Jira and Bitbucket access, then retry.'));}
            finally{scan.disabled=false;}
          });
          proof.insertBefore(scan,proof.querySelector('article'));
        }
        if (data.commit) proof.append(node('small','Candidate commit · '+data.commit));
      } catch {
        if (version === generation && request === id) proof.replaceChildren(node('p','Criteria unavailable. Check issue access and refresh.'));
      }
    }
    if (surface === 'project') {
      panel.append(node('p','Loading recent Jira changes…'));
      try {
        const {issues} = await invoke('getRecentIssues');
        if (version !== generation) return;
        panel.replaceChildren();
        if (!issues.length) {
          guide.open=true;
          panel.append(node('p','No visible Jira changes.'),button('Report a change',()=>openFeature('Jira Change Reporting')));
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
    panel.append(button('Refresh criteria',load),proof);
    await load();
  }
  async function connections(version) {
    const grid=node('div');
    grid.className='cl-connection-grid';
    body.append(button('Refresh settings',()=>choose('Connections')),grid);
    const policy = node('details');
    policy.append(node('summary','Configure project release policy'));
    const anchor = node('div');
    policy.append(anchor);
    body.insertBefore(policy,grid);
    let mounted = false;
    policy.addEventListener('toggle',()=>{
      if (policy.open && !mounted) { mounted=true; mountReleaseSetup(anchor,invoke,{embedded:true}); }
    });
    const state = await invoke('getConnectionSettings').catch(()=>null);
    if(version!==generation)return;
    for(const [name,,,field] of integrations) {
      const card=node('article'), status=node('p',field ? (state ? (state[field] ? 'Configured' : 'Setup required') : 'Settings unavailable') : 'Verification pending');
      status.setAttribute('role','status');
      card.append(node('h3',name),status);
      const setup=node('details');
      setup.append(node('summary','Setup and verification'),node('p',setupSteps[name]));
      card.append(setup);
      if (['Bitbucket Cloud','Bitbucket Pipelines and Passport','Pact','Argo'].includes(name)) {
        setup.append(button('Edit project policy',()=>{policy.open=true;policy.querySelector('summary').focus();}));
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
      if(name==='Bitbucket Cloud'||name==='Bitbucket Pipelines and Passport') {
        const verify=button('Check repository and pipeline access',async()=>{
          verify.disabled=true;
          try {
            const result=await invoke('checkReleaseConnection');
            status.textContent=result.message+' · '+new Date().toLocaleTimeString();
          } catch {status.textContent='Check failed. Review authorization and retry.';}
          finally {verify.disabled=false;}
        });
        setup.append(verify);
      }
      if(name === 'Postmark email') {
        const verify=button('Check intake receipts',async()=>{
          verify.disabled=true;
          try {const result=await invoke('getEmailRecovery');status.textContent=result.configured ? result.rows.length+' visible recovery records. Confirm successful delivery on its Jira issue.' : 'Project email intake setup required.';}
          catch {status.textContent='Receipts unavailable. Check project admin access.';}
          finally {verify.disabled=false;}
        });
        setup.append(verify);
      }
      if(name==='Confluence'){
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
  for(const place of ['Today','Changes','Releases','Customers','Connections']){
    const tab=button(place,()=>choose(place));
    if(place==='Customers')tab.hidden=true;
    tabs.set(place,tab);nav.append(tab);
  }
  const syncCrm = enabled => {
    tabs.get('Customers').hidden=!enabled;
    if(!enabled && destination==='Customers')choose('Today');
  };
  invoke('jiraCrm',{action:'overview'}).then(result=>syncCrm(result.enabled===true)).catch(()=>{});
  choose('Today');
  return syncCrm;
}
