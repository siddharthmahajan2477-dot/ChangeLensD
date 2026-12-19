import { approveCloudOrigin } from './cloud-egress.js';
import { healthEndpoint } from '../release/cloud-verification.js';
import { cloudFailureAction } from './home-next-action.js';
import { matchingCloudProviders, cloudFieldHelp } from './cloud-setup-guide.js';
import { cloudProviders, validCloudEnvironment } from '../release/cloud-connection.js';
import { customerCloudEndpoint } from '../release/customer-cloud.js';

function node(tag,text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}

export function mountCloudConnections(host,invoke,onChanged,{open=false,environment:requestedEnvironment}={}) {
  const panel = node('details');
  const status = node('p');
  status.setAttribute('role','status');
  const settings = node('div');
  const fix = node('button');
  fix.type='button';
  fix.hidden=true;
  const feedback=node('div');
  feedback.className='cl-inline-feedback';
  feedback.append(status,fix);
  const showFix=(label,run)=>{fix.textContent=label;fix.onclick=run;fix.hidden=false;};
  let editConnection, pendingEdit, pendingHealth;
  panel.append(node('summary','Connect Cloud'),feedback,settings);
  host.append(panel);
  let loaded = false;
  let busy = false;

  async function load() {
    busy = true;
    fix.hidden=true;
    settings.replaceChildren();
    status.textContent = 'Loading project connections…';
    try {
      const data = await invoke('getCloudConnections');
      show(data);
      status.textContent = data.connections.length ? '' : 'No browser-managed connections saved for this project.';
      loaded = true;
      if (pendingHealth) {
        const name=pendingHealth;
        pendingHealth=undefined;
        openHealthSetup(name);
      }
      if (pendingEdit) {
        const name=pendingEdit;
        pendingEdit=undefined;
        openEditor(name);
      }
      return true;
    } catch {
      status.textContent = 'Could not load project connections.';
      loaded = false;
      showFix('Retry loading connections',load);
      return false;
    } finally { busy = false; }
  }

  function show({canManage,connections}) {
    const list = node('ul');
    let requestedRow;
    editConnection=undefined;
    if (connections.length) settings.append(node('h4','Saved connections'));
    for (const connection of [...connections].sort((a,b)=>a.environment.localeCompare(b.environment))) {
      const item = node('li',connection.environment + ' · ' + cloudProviders[connection.provider].label + ' · ' + connection.resource);
      if (connection.environment===requestedEnvironment) {
        requestedRow=item;
        item.tabIndex=-1;
        item.className='cl-cloud-saved-target';
      }
      if (canManage) {
        const test = node('button','Retest');
        const update = node('button','Update credentials');
        update.onclick=()=>editConnection?.(connection.environment);
        const disconnect = node('button','Disconnect');
        const confirm = node('button','Confirm disconnect');
        confirm.hidden = true;
        test.onclick = () => run({action:'test',environment:connection.environment});
        disconnect.onclick = () => { confirm.hidden = !confirm.hidden; };
        confirm.onclick = () => run({action:'disconnect',environment:connection.environment,expectedVersion:connection.checkedAt});
        item.append(test,update,disconnect,confirm,healthSetup(connection.environment,invoke,onChanged));
        if (connection.provider==='zoho-appsail') item.append(appSailSetup(connection.environment,invoke));
      }
      list.append(item);
    }
    settings.append(list);
    if (requestedRow) {
      (requestedRow.querySelector('button') ?? requestedRow).focus({preventScroll:true});
      requestedRow.scrollIntoView({block:'nearest'});
    }
    if (!canManage) {
      settings.append(node('p','Ask a Jira project administrator to manage cloud connections.'));
      return;
    }
    const form = node('form');
    form.className='cl-cloud-wizard';
    const provider = node('select');
    provider.size=5;
    const search = node('input');
    search.type='search';
    search.placeholder='Search providers';
    const category = node('select');
    for (const [value, label] of [['','All categories'],['application','Application hosting'],
      ['cluster','Kubernetes and OpenShift'],['compute','Compute instances']]) category.add(new Option(label, value));
    const providerStep=node('fieldset');
    const workloadStep=node('fieldset');
    const verifyStep=node('fieldset');
    const stepLabels=['Provider','Workload','Test and save'];
    const sections=[providerStep,workloadStep,verifyStep];
    sections.forEach((section,index)=>section.append(node('legend',stepLabels[index])));
    const progress=node('p','', 'cl-cloud-progress');
    progress.setAttribute('aria-live','polite');
    let providerId='';
    let step=0;
    function chooseStep(index) {
      step=index;
      sections.forEach((section,position)=>{section.hidden=position!==index;});
      progress.textContent='Step '+(index+1)+' of '+sections.length+' · '+stepLabels[index];
      (index===0 ? search : index===1 ? environment : test).focus({preventScroll:true});
    }
    function filterProviders() {
      const filtered = Boolean(search.value.trim() || category.value);
      provider.hidden = nextProvider.hidden = !filtered;
      provider.replaceChildren(...(filtered ? matchingCloudProviders(search.value,category.value) : [])
        .map(([id,entry])=>new Option(entry.label,id)));
      if (providerId && [...provider.options].some(option=>option.value===providerId)) provider.value=providerId;
      else provider.selectedIndex=-1;
    }
    const environment = node('input');
    environment.required = true;
    environment.maxLength = 64;
    environment.placeholder = 'Environment from your Jira release policy';
    const fields = node('div');
    const help = node('p');
    const permissions = node('p');
    const providerAccess = {
      'zoho-appsail':'Use Zoho OAuth credentials with ZohoCatalyst.appsail.Read. This reads the service status flag. Check the Catalyst Deployments tab for individual deployment results.',
      digitalocean:'Use a token with app:read access to the selected app.',
      'cloudflare-pages':'Use a Pages Metadata Read or Pages Read token for the selected account.',
      cloudflare:'Use a Workers Scripts Read or Workers Metadata Read-Only token for the selected account.',
      northflank:'Use a token that can read deployment history for this service.',
      openstack:'Use a project-scoped Keystone token. Enter the public Nova v2.1 API base URL.',
      heroku:'Use a token that can read releases for the selected app.',
      railway:'Use a Railway project token scoped to the selected Railway environment.',
      fly:'Use a read-only token for the selected Fly.io app.',
      render:'Use a credential with access to the selected service and its deployment history.',
      vercel:'Use a team-scoped credential with access to the project and its production hostname.',
      netlify:'Use a credential with access to the published site deployment.',
      aws:'Required AWS access: ecs:DescribeServices, ecs:ListTasks and ecs:DescribeTasks for the selected workload.',
      azure:'Required Azure access: read the selected Container App and its revisions.',
      'aws-lambda':'Allow lambda:GetAlias on the configured function alias.',
      'azure-app-service':'Grant read access to deployment records on the selected App Service.',
      'firebase-hosting':'Grant the service account read access to the selected Hosting site and its live channel.',
      gcp:'Required Cloud Run access: run.services.get and run.revisions.get for the selected workload.'
    };
    function label(text,control,example) {
      const wrapper = node('label',text + ' ');
      wrapper.append(control);
      const row = node('div');
      row.append(wrapper);
      if (example) {
        const info=node('details');
        info.className='cl-cloud-field-help';
        info.append(node('summary','Where do I find this?'),node('p',example));
        row.append(info);
      }
      return row;
    }
    function inputs() {
      fields.replaceChildren();
      const definition = cloudProviders[providerId];
      permissions.textContent = providerId.startsWith('native-')
        ? 'Use credentials scoped to reading this provider instance. The result shows VM state and the provider image ID when available.'
        : providerAccess[providerId] ??
        'Use the cluster’s reachable HTTPS API and a token with get access to this Deployment. An Atlassian admin approves the API domain in Jira.';
      for (const [key,labelText] of Object.entries(definition.fields)) {
        const field = node(key === 'privateKey' ? 'textarea' : 'input');
        field.name = key;
        field.required = key !== 'sessionToken';
        field.autocomplete = 'off';
        field.spellcheck = false;
        if (key !== 'privateKey' && definition.secrets.includes(key)) field.type = 'password';
        const example=cloudFieldHelp(key,labelText,definition.secrets.includes(key));
        fields.append(label(labelText,field,example));
      }
    }
    search.oninput=category.onchange=filterProviders;
    editConnection=(name)=>{
      const saved=connections.find(connection=>connection.environment===name);
      if (!saved) return;
      search.value='';
      providerId=saved.provider;
      filterProviders();
      inputs();
      fillEnvironment(saved.environment);
      status.textContent='Enter the current workload details and a new read credential for '+saved.environment+'.';
      fix.hidden=true;
      chooseStep(1);
      form.scrollIntoView({block:'nearest'});
      return true;
    };
    function fillEnvironment(name) {
      environment.value=name;
      environment.oninput?.();
    }
    environment.oninput = () => {
      help.textContent = connections.some(connection => connection.environment === environment.value.trim())
        ? 'Test and save will replace the existing browser-managed connection for this environment.' : '';
    };
    const save = node('button','Test and save');
    save.type = 'submit';
    const test = node('button','Test without saving');
    test.type = 'button';
    const nextProvider=node('button','Continue to workload');
    const nextWorkload=node('button','Continue to test');
    const changeProvider=node('button','Back to providers');
    const editWorkload=node('button','Back to workload');
    for (const button of [nextProvider,nextWorkload,changeProvider,editWorkload]) button.type='button';
    const review=node('p');
    const chooseProvider=()=>{
      if (!provider.value) {
        status.textContent='Choose a provider from the search results.';
        provider.focus();
        return;
      }
      if (providerId!==provider.value) {
        providerId=provider.value;
        inputs();
      }
      status.textContent='';
      chooseStep(1);
    };
    const finishWorkload=()=>{
      for (const field of workloadStep.querySelectorAll('input,textarea')) if (!field.reportValidity()) return;
      if (!validCloudEnvironment(environment.value.trim())) {
        status.textContent='Enter the Jira environment name.';
        environment.focus();
        return;
      }
      review.textContent=cloudProviders[providerId].label+' · '+environment.value.trim();
      status.textContent='';
      chooseStep(2);
    };
    nextProvider.onclick=chooseProvider;
    nextWorkload.onclick=finishWorkload;
    changeProvider.onclick=()=>chooseStep(0);
    editWorkload.onclick=()=>chooseStep(1);
    const send = async action => {
      if (busy || step!==2) return;
      const name = environment.value.trim();
      const old = connections.find(connection => connection.environment === name);
      const config = Object.fromEntries(new FormData(form));
      await run({action,provider:providerId,environment:name,config,expectedVersion:old?.checkedAt ?? ''},()=>chooseStep(1));
    };
    form.onsubmit = event => {
      event.preventDefault();
      if (step===0) chooseProvider();
      else if (step===1) finishWorkload();
      else void send('save');
    };
    test.onclick = () => send('test');
    provider.setAttribute('aria-label', 'Provider');
    providerStep.append(label('Find a provider',search),label('Category',category),
      node('p','Connector listed; live verification status varies by provider.'),provider,nextProvider);
    workloadStep.append(label('Jira environment',environment,'Use the environment name in your Jira release policy.'),
      help,permissions,fields,changeProvider,nextWorkload);
    verifyStep.append(review,editWorkload,test,save);
    workloadStep.hidden=verifyStep.hidden=true;
    progress.textContent='Step 1 of 3 · Provider';
    filterProviders();
    form.noValidate=true;
    form.append(progress,...sections);
    settings.append(form);
  }

  async function run(payload,editWorkload) {
    if (busy) return false;
    busy = true;
    settings.inert = true;
    fix.hidden=true;
    status.textContent = payload.action === 'disconnect' ? 'Disconnecting…' : 'Checking provider access…';
    try {
      if (payload.config?.endpoint) {
        const endpoint = customerCloudEndpoint(payload.config.endpoint,payload.provider === 'openstack');
        if (!endpoint) {
          status.textContent = 'Enter a valid HTTPS API endpoint with a DNS hostname and no credentials in the URL.';
          showFix(cloudFailureAction(payload,'invalid-endpoint'),editWorkload);
          return false;
        }
        try {
          await approveCloudOrigin(endpoint.origin);
        } catch {
          status.textContent = 'An Atlassian site admin must approve this API domain.';
          showFix(cloudFailureAction(payload,'hosting-approval'),()=>run(payload,editWorkload));
          return false;
        }
      }
      const result = await invoke('manageCloudConnection',payload);
      if (result.ok && payload.action !== 'test') {
        if (!await load()) return false;
        onChanged();
      }
      status.textContent = result.message;
      if (!result.ok) {
        const action=payload.action==='disconnect' ? load : editWorkload ??
          (['access-denied','authentication-required','resource-not-found'].includes(result.reason) ? ()=>editConnection?.(payload.environment) : ()=>run(payload));
        showFix(cloudFailureAction(payload,result.reason),action);
      }
      return result.ok;
    } catch {
      status.textContent = 'Could not finish the request. Check your project access and retry.';
      showFix(payload.action==='disconnect'?'Reload saved connections':'Retry connection check',
        payload.action==='disconnect'?load:()=>run(payload,editWorkload));
      return false;
    } finally {
      busy = false;
      settings.inert = false;
    }
  }

  panel.ontoggle = () => {
    if (panel.open && !loaded && !busy) void load();
    if (!panel.open) {
      for (const field of settings.querySelectorAll('input[type=password], textarea')) field.value = '';
    }
  };
  if (open) {
    panel.open=true;
    void load();
  }
  function openEditor(name){
    if (!editConnection?.(name) && loaded) {
      status.textContent='This connection has no editable credentials here. Ask a Jira project admin to check its setup.';
    }
  }
  function openHealthSetup(name) {
    const details=[...settings.querySelectorAll('[data-cloud-health]')].find(row=>row.dataset.cloudHealth===name);
    if (!details) {
      status.textContent='A Jira project administrator can configure health checks for a saved cloud connection.';
      return;
    }
    details.open=true;
    details.querySelector('input').focus();
  }
  return {
    openHealth(name){
      panel.open=true;
      if(loaded) openHealthSetup(name);
      else {
        pendingHealth=name;
        if(!busy) void load();
      }
      panel.scrollIntoView({block:'nearest'});
    },
    openSetup(name,update=false){
      panel.open=true;
      if (update && name) {
        if (loaded) openEditor(name);
        else {
          pendingEdit=name;
          if (!busy) void load();
        }
      } else panel.querySelector('summary').focus({preventScroll:true});
      panel.scrollIntoView({block:'nearest'});
    }
  };
}

function appSailSetup(environment,invoke) {
  const section=node('details');
  const key=node('input');
  key.autocomplete='off';
  key.spellcheck=false;
  key.maxLength=256;
  const label=node('label','CI signing public key (Ed25519) ');
  label.append(key);
  const save=node('button','Set up signed AppSail results');
  save.type='button';
  const result=node('p');
  result.setAttribute('role','status');
  const output=node('pre');
  output.hidden=true;
  save.onclick=async()=>{
    const publicKey=key.value.trim();
    if (!publicKey) {result.textContent='Enter the public key for your CI signer.';key.focus();return;}
    save.disabled=true;
    output.hidden=true;
    try {
      const config=await invoke('saveAppSailRunBinding',{environment,publicKey});
      if (!config.ok) {result.textContent=config.message;return;}
      key.value='';
      output.textContent=Object.entries({CL_APPSAIL_OUTCOME_URL:config.url,CL_INSTALLATION_ID:config.installationId,
        CL_PROJECT_ID:config.projectId,CL_ENVIRONMENT:config.environment,ZOHO_ORG_ID:config.zohoOrg,
        ZOHO_PROJECT_ID:config.zohoProject,ZOHO_APPSAIL_ID:config.zohoService,ZOHO_APPSAIL_NAME:config.serviceName,
        ZOHO_DC:config.dataCenter}).map(([name,value])=>name+'='+value).join('\n');
      output.hidden=false;
      result.textContent='Signing setup saved. Copy these settings to your CI deployment job.';
    } catch {result.textContent='Could not save the signing setup. Check the Ed25519 public key and project administrator access, then retry.';}
    finally {save.disabled=false;}
  };
  section.append(node('summary','AppSail deployment results'),
    node('p','Link a CI signer to receive Development deployment command results. Keep the private signing key in CI.'),label,save,result,output);
  return section;
}

function healthSetup(environment,invoke,onChanged) {
  const details=node('details');
  details.dataset.cloudHealth=environment;
  const input=node('input');
  input.type='url';
  input.placeholder='Public HTTPS health endpoint';
  input.maxLength=300;
  const label=node('label','Health URL ');
  label.append(input);
  const status=node('p');
  status.setAttribute('role','status');
  const save=node('button','Save health URL');
  const remove=node('button','Remove health URL');
  async function submit(clear) {
    const target=clear ? null : healthEndpoint(input.value.trim());
    if (!clear && !target) {status.textContent='Enter a public HTTPS health URL with a path.';input.focus();return;}
    save.disabled=remove.disabled=true;
    try {
      if(target) await approveCloudOrigin(target.origin);
      const result=await invoke('saveCloudHealth',{environment,endpoint:target?.url??''});
      status.textContent=result.message;
      if(result.ok) {
        if(clear)input.value='';
        onChanged();
      }
    } catch {status.textContent='Could not save. Check Jira project permissions and Atlassian approval for this domain.';}
    finally {save.disabled=remove.disabled=false;}
  }
  save.type=remove.type='button';
  save.onclick=()=>submit(false);
  remove.onclick=()=>submit(true);
  details.append(node('summary','Post-deploy health check'),node('p','ChangeLens checks HTTP reachability without credentials and does not follow redirects.'),
    label,save,remove,status);
  return details;
}
