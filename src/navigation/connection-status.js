import { cloudProviders } from '../release/cloud-connection.js';

const integrations = [
  ['Jira','jira'],['Confluence'],['Bitbucket Cloud','oauthEnabled'],['Bitbucket Pipelines','bitbucket'],
  ['GitHub Actions','github'],['Teamwork Graph'],['Postmark email','mail'],['Pact','pact'],
  ['Argo','rollout'],['Rovo'],['Atlassian MCP'],['Forge LLM','llm'],['Optional CRM']
];

export function connectionRows(settings,cloud,checks) {
  const rows=integrations.map(([name,field])=>({
    name,status:checks.get(name) ?? (name==='Bitbucket Cloud' && settings?.bitbucketAuthorized ? 'Account authorized' :
      field && settings?.[field] ? 'Check required' :
      settings ? (field ? 'Setup needed' : 'Check required') : 'Status unavailable'),
    connected:['Connected','Enabled','Signed evidence available'].includes(checks.get(name)) ||
      (!checks.has(name) && name==='Bitbucket Cloud' && settings?.bitbucketAuthorized===true)
  }));
  if (!cloud?.length) rows.push({kind:'cloud',name:'Cloud deployments',status:cloud ? 'Setup needed' : 'Status unavailable',connected:false});
  for (const connection of cloud ?? []) {
    const name=cloudProviders[connection.provider]?.label;
    if (!name) continue;
    const check=checks.get('cloud:'+connection.environment);
    const saved=Number.isFinite(Date.parse(connection.checkedAt));
    rows.push({kind:'cloud',environment:connection.environment,name:name+' · '+connection.environment,connected:check ? check==='Connected' : saved,
      status:check ?? (saved ? verificationAge(connection.checkedAt) : 'Not verified')});
  }
  return rows;
}

export function verificationAge(value,now=Date.now()) {
  const minutes=Math.max(0,Math.floor((now-Date.parse(value))/60000));
  if (!Number.isFinite(minutes)) return 'Check required';
  if (minutes<1) return 'Verified just now';
  if (minutes<60) return 'Verified '+minutes+' min ago';
  const hours=Math.floor(minutes/60);
  return hours<24 ? 'Verified '+hours+' hr ago' : 'Verified '+Math.floor(hours/24)+' days ago';
}

export function connectionAction(row) {
  if (row.kind==='cloud' || row.name==='Cloud deployments') {
    return {target:'cloud',environment:row.environment,label:row.environment?'Open saved connection':'Connect Cloud'};
  }
  if (row.name==='Atlassian MCP') return {target:'ai',label:'Open AI Connections'};
  if (row.name==='Jira') return {target:'jira',label:'Open Workspace'};
  if (row.name==='Bitbucket Cloud' && !row.connected) return {target:'Bitbucket Cloud',label:'Sign in or check access'};
  return {target:row.name==='Bitbucket Pipelines'?'Bitbucket Pipelines and Passport':row.name,label:'Open setup'};
}

export function connectionCheck(operation,payload,result) {
  if (result?.status === 'connected') {
    if (operation === 'saveGitHubCredential' || operation === 'saveGitHubAppConnection') return [['GitHub Actions', 'Connected']];
    if (operation === 'savePactCredential') return [['Pact', 'Connected']];
  }
  if (operation==='checkReleaseConnection') {
    const connected=result?.status==='connected'?'Connected':result?.reason==='access-denied'?'Access denied':'Check required';
    if (result?.provider==='github') return [['GitHub Actions',connected]];
    if (result?.provider==='bitbucket') return [['Bitbucket Cloud',connected],['Bitbucket Pipelines',connected]];
  }
  if (operation==='authorizeBitbucket' && result?.status==='connected') return [['Bitbucket Cloud','Connected']];
  if (operation==='getBitbucketContext' && result?.status==='available') return [['Bitbucket Cloud','Connected']];
  if (operation==='getConfluencePage') return [['Confluence',result?.status==='available'?'Connected':'Access not verified']];
  if (operation==='getGraphPullRequests') return [['Teamwork Graph',result?.status==='ok'?'Connected':'Access not verified']];
  if (operation==='jiraCrm' && ['ok','saved'].includes(result?.status) && typeof result.enabled==='boolean') {
    return [['Optional CRM',result.enabled?'Enabled':'Disabled']];
  }
  if (operation==='verifyConnectionIssue' && typeof result?.connectionVerified==='boolean' &&
      ['Teamwork Graph','Forge LLM','Argo'].includes(payload?.provider)) {
    return [[payload.provider,result.connectionVerified ? (payload.provider==='Argo'?'Signed evidence available':'Connected') : 'Access not verified']];
  }
  if (operation==='manageCloudConnection' && payload?.action==='test' && !payload.config) {
    return [['cloud:'+payload.environment,result?.ok?'Connected':result?.reason==='access-denied'?'Access denied':'Check required']];
  }
  return [];
}

function node(tag,text,className) {
  const element=document.createElement(tag);
  if (text) element.textContent=text;
  if (className) element.className=className;
  return element;
}

export function mountConnectionStatus(hero,call,navigate) {
  const tab=node('details',null,'cl-connection-status');
  const summary=node('summary','Connection status');
  const panel=node('div',null,'cl-connection-status-panel');
  const list=node('ul');
  const loading=node('p','', 'workspace-sr-only');
  loading.setAttribute('role','status');
  tab.append(summary,panel);
  panel.append(loading,list);
  hero.append(tab);
  const checks=new Map();
  let settings, cloud, refreshId=0;
  const listeners=new Set();
  const rows=()=>connectionRows(settings,cloud,checks);
  const notify=()=>{for (const listener of listeners) listener(rows());};
  function render() {
    list.replaceChildren(...rows().map(connection=>{
      const {name,status,connected}=connection;
      const row=node('li');
      const action=connectionAction(connection);
      const control=node('button',null,'cl-connection-row');
      control.type='button';
      control.title=action.label;
      control.onclick=()=>{tab.open=false;navigate(action);};
      const dot=node('span',null,'cl-connection-indicator');
      dot.dataset.connected=String(connected);
      dot.setAttribute('aria-hidden','true');
      row.title=status;
      const text=node('span',name);
      text.append(node('small',status,'cl-connection-reason'));
      control.append(text,dot);
      row.append(control);
      return row;
    }));
  }
  async function refresh() {
    const id=++refreshId;
    loading.textContent='Reading connection status.';
    const [settingsResult,cloudResult]=await Promise.allSettled([call('getConnectionSettings'),call('getCloudConnections')]);
    if (id!==refreshId) return;
    settings=settingsResult.status==='fulfilled'?settingsResult.value:undefined;
    cloud=cloudResult.status==='fulfilled'?cloudResult.value?.connections:undefined;
    if (settings) checks.set('Jira','Connected');
    else checks.delete('Jira');
    render();
    loading.textContent='Connection status updated.';
    notify();
  }
  tab.addEventListener('toggle',()=>{if(tab.open){render();void refresh();}});
  tab.addEventListener('keydown',event=>{
    if (event.key==='Escape' && tab.open) {
      event.stopPropagation();
      tab.open=false;
      summary.focus();
    }
  });
  const invoke=async (operation,payload)=>{
    const result=await call(operation,payload);
    const updates=connectionCheck(operation,payload,result);
    for (const [name,status] of updates) checks.set(name,status);
    if (updates.length) {
      if (tab.open) render();
      notify();
    }
    if (operation==='manageCloudConnection' && result?.ok && payload.action!=='test') {
      checks.delete('cloud:'+payload.environment);
      if (tab.open || listeners.size) void refresh();
    }
    if (operation==='saveReleasePolicy') {
      for (const name of ['Bitbucket Cloud','Bitbucket Pipelines','GitHub Actions','Argo','Pact']) checks.delete(name);
      if (tab.open || listeners.size) void refresh();
    }
    return result;
  };
  return {invoke,refresh,subscribe:listener=>listeners.add(listener)};
}

const diagramConnections = new Map([
  ['Postmark Email Intake','Postmark email'],['Email Intake Recovery','Postmark email'],
  ['Bitbucket Pipelines Test Evidence','Bitbucket Pipelines'],['Pact Consumer Compatibility','Pact'],
  ['Bitbucket Cloud Pull Request Lookup','Bitbucket Cloud'],['Direct and Transitive npm Dependency Scanning','Bitbucket Cloud'],
  ['Teamwork Graph Pull Request Lookup','Teamwork Graph'],['Confluence Page Reader','Confluence'],
  ['Confluence Proposals, Diffs, and Reviewer Approval','Confluence'],
  ['Pin a Confluence whiteboard decision','Confluence'],['Confluence page-change alerts','Confluence'],
  ['Rovo ChangeLens Assistant','Rovo'],['Atlassian MCP Tools','Atlassian MCP'],
  ['Forge LLM release brief','Forge LLM'],['Argo Canary Verification','Argo'],['Optional CRM','Optional CRM'],
  ['Environment and deployed-build lookup','Cloud deployments']
]);

export function diagramConnection(name,rows) {
  const integration=diagramConnections.get(name);
  if (!integration) return null;
  if (integration === 'Cloud deployments') {
    const verified=rows.filter(row=>row.kind==='cloud'&&row.connected).length;
    return {name:integration,connected:verified>0,status:verified?verified+' verified cloud connection(s)':'Cloud connection not verified'};
  }
  return rows.find(row=>row.name===integration) ?? {name:integration,connected:false,status:'Connection status unavailable'};
}
