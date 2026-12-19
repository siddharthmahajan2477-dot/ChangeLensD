import { connectionAction, diagramConnection } from './connection-status.js';
import { createRequestClient } from './request-client.js';
import {projectBrief, issueBrief} from './work-brief.js';
import { mapParts, mapFeatures, stickyFeature } from './diagram-catalog.js';
import { relatedFeatures } from './connections.js';
import { diagramIcon } from './diagram-icon.js';
import { mountReviewTool } from './review-tools.js';
import './diagram.css';

function el(tag,text,cls) {
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
function button(label,fn,cls='') {
  const node=el('button',label,'cld-button '+cls);
  node.type='button';
  node.addEventListener('click',fn);
  return node;
}
function label(name,input) {
  const node=el('label',name); node.append(input); return node;
}
export function mountDiagram({ dashboard, hero, preview, crm, surface, invoke, getContext, activate, restore, current, reset, otherSurface, connectionStatus, openConnection }) {
  function handoff(name){if(surface==='project' && active)mode(false);return otherSurface(name);}
  const toolbar=el('div',null,'cld-toolbar'), tabs=el('div',null,'cld-tabs');
  const workspace=button('Workspace',()=>mode(false)), diagram=button('Diagram',()=>mode(true));
  const notesButton=button('Sticky notes',()=>open(stickyFeature));
  tabs.append(workspace,diagram);
  const reportButton=button('Report',()=>open('Project Reports and Saved Baselines'));
  for(const [node,id] of [[workspace,'workspace'],[diagram,'diagram'],[reportButton,'report'],[notesButton,'notes']])node.prepend(diagramIcon(id));
  toolbar.append(tabs,reportButton,notesButton);
  hero.append(toolbar);
  const root=el('section',null,'cld-root'), head=el('div',null,'cld-head'), title=el('h2','Feature map');
  const query=el('input'); query.type='search'; query.placeholder='Find a feature or action'; query.setAttribute('aria-label',query.placeholder);
  const atlas=el('div',null,'cld-atlas'), focus=el('div',null,'cld-focus'), side=el('aside',null,'cld-context'), center=el('section',null,'cld-center'), rail=el('aside',null,'cld-activity');
  const trail=el('div',null,'cld-trail'), windowBox=el('section',null,'cld-window'), windowHead=el('header'), windowTitle=el('h2'), body=el('div',null,'cld-body');
  const close=button('Close',()=>overview(true)); windowHead.append(windowTitle,close); windowBox.append(windowHead,body);
  center.append(trail,windowBox); focus.append(side,center,rail);
  const count=el('span',mapFeatures.size+' features · 8 parts + optional CRM','cld-count');
  const fit=button('Fit',()=>{atlas.style.zoom='1';atlas.style.zoom=String(Math.min(1,root.clientWidth/Math.max(1,atlas.scrollWidth)));root.scrollTo(0,0);});
  function scale(delta){atlas.style.zoom=String(Math.min(1.4,Math.max(0.7,Math.round(((parseFloat(atlas.style.zoom)||1)+delta)*10)/10)));}
  const zoom=el('div',null,'cld-tabs');zoom.append(button('−',()=>scale(-.1)),fit,button('+',()=>scale(.1)));
  let showAll = false;
  const toggleMap = button('Show all features', () => {
    showAll = !showAll;
    toggleMap.textContent = showAll ? 'Show release path' : 'Show all features';
    toggleMap.setAttribute('aria-expanded', String(showAll));
    paintMap();
  });
  toggleMap.setAttribute('aria-expanded', 'false');
  query.hidden = true;
  head.append(title, toggleMap, count, query, zoom);root.append(head,atlas,focus);dashboard.append(root);
  const extra=el('div',null,'cld-extra'); dashboard.append(extra); extra.hidden=true;
  const issueRequests = createRequestClient(invoke);
  let active=false, selected='', issueKey='', busy=false, version=0, pageData=null, loadError='', draftTarget='', editorOpen=false;
  const brief=el('section',null,'cld-work-brief'), briefHome=el('div',null,'cld-brief-home');
  const briefHeader=el('header'), briefText=el('div');
  const reloadBrief=button('Refresh summary',loadBrief);
  briefHeader.append(el('h3','Your work summary'),reloadBrief);
  briefText.setAttribute('aria-live','polite');
  brief.append(briefHeader,briefText);briefHome.append(brief);hero.append(briefHome);
  async function loadBrief(){
    reloadBrief.disabled=true;briefText.textContent='Reading visible Jira work…';
    try{
      const result=surface==='project'
        ?projectBrief(await invoke('getProjectReport',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}))
        :issueBrief(...await Promise.all([invoke('getIssueContext'),invoke('getCurrentChecklist').catch(()=>null)]));
      const next=el('p');next.append(el('strong','Next up '));
      if(result.feature)next.append(button(result.next,()=>open(result.feature)));
      else if(result.key)next.append(button(result.next,async()=>{try{const {router}=await import('@forge/bridge');await router.open('/browse/'+encodeURIComponent(result.key));}catch{briefText.append(el('p','Could not open the Jira issue.'));}}));
      else next.append(result.next);
      briefText.replaceChildren(el('p',result.progress),next,el('small',result.coverage));
    }catch{briefText.textContent='Could not read the work summary. Check Jira access or refresh.';}
    finally{reloadBrief.disabled=false;}
  }
  void loadBrief();
  let issueOptions=[], projectKey='', contextError='';
  let atlasScroll=[0,0], workspaceY=0;
  const text=el('textarea');text.maxLength=1200;text.rows=4;
  const target=el('select');
  for(const g of mapParts) {
    const opt=document.createElement('optgroup');opt.label=g.title;
    for(const name of [g.title,...g.features.map(f=>f.name)]) opt.append(new Option(name,name));
    target.append(opt);
  }
  const message=el('p');message.setAttribute('role','status');
  const pin=button('Pin to Jira issue',saveNote);
  const noteEditor=el('div',null,'cld-paper');noteEditor.append(el('h3','New sticky note'),label('Attach to',target),label('Note',text),el('small','People who can read this Jira comment can read the note.'),pin,message);

  let connectionRows=[];
  function updateConnectionDot(card) {
    const connection=diagramConnection(card.dataset.connectionFeature,connectionRows);
    if (!connection) return;
    const label=connection.name+' · '+connection.status;
    const dot=card.querySelector('.cl-connection-indicator');
    dot.dataset.connected=String(connection.connected);
    card.title=card.dataset.connectionTitle+' · '+label;
    card.setAttribute('aria-label',card.dataset.connectionLabel+' · '+label);
    const explanation=card.parentElement?.querySelector(':scope > .cld-connection-controls > .cld-connection-state');
    if (card.tagName==='STRONG' && explanation) explanation.textContent=connection.status;
  }
  function addConnectionDot(card,name) {
    if (!connectionStatus || !diagramConnection(name,connectionRows)) return;
    card.dataset.connectionFeature=name;
    card.dataset.connectionTitle=card.title || name;
    card.dataset.connectionLabel=card.getAttribute('aria-label') || name;
    const dot=el('span',null,'cl-connection-indicator');
    dot.setAttribute('aria-hidden','true');
    card.append(dot);
    updateConnectionDot(card);
  }
  connectionStatus?.subscribe(rows=>{
    connectionRows=rows;
    root.querySelectorAll('[data-connection-feature]').forEach(updateConnectionDot);
  });

  let collapsed=new Set();
  function paintMap() {
    const term=query.value.trim().toLowerCase();
    atlas.replaceChildren();
    query.hidden = count.hidden = !showAll;
    if (!showAll) {
      const path = el('div', null, 'cld-lane');
      for (const [label, name] of [
        ['Intake', 'Jira Change Reporting'],
        ['Evidence', 'Replay a resolved incident'],
        ['Approval', 'Release Approval Snapshots'],
        ['Cloud', 'Environment and deployed-build lookup']
      ]) path.append(button(label, () => open(name), 'cld-step'));
      atlas.append(path);
      return;
    }
    let found=0;
    for(const [name,parts] of [['Change lifecycle',mapParts.slice(0,5)],['Shared tools',mapParts.slice(5)]]) {
      const lane=el('div',null,'cld-lane');
      for(const p of parts) {
        const matches=p.features.filter(f=>f.status !== 'internal' && [p.title,f.name,...(f.details||[]).map(d=>d.name)].some(v=>v.toLowerCase().includes(term)));
        if(!matches.length)continue;
        const group=el('section',null,'cld-group');group.dataset.category=p.id;
        const top=button(p.title,()=>{collapsed.has(p.id)?collapsed.delete(p.id):collapsed.add(p.id);paintMap();atlas.querySelector('[data-category="'+p.id+'"] button')?.focus();},'cld-part');
        top.prepend(diagramIcon(p.id));top.append(el('small',String(matches.length)));top.setAttribute('aria-expanded',String(!!term||!collapsed.has(p.id)));group.append(top);
        for(const f of matches) {
          const b=button(f.name,()=>open(f.name),'cld-leaf');b.dataset.name=f.name;b.dataset.status=f.status;b.title=f.status+' · '+f.name;b.setAttribute('aria-label',f.name+' · '+f.status);
          b.append(el('small', f.status));
          addConnectionDot(b,f.name);
          if(!term&&collapsed.has(p.id))b.hidden=true;group.append(b);found++;
          if(term)for(const detail of f.details||[])if(detail.name.toLowerCase().includes(term))group.append(button(detail.name+' · '+detail.surface,()=>open(f.name,detail),'cld-sub'));
        }
        lane.append(group);
      }
      if(lane.children.length)atlas.append(el('h3',name),lane);
    }
    if(found===0)atlas.append(el('p','No matching features. Try a feature, part or action name.'));
  }
  function dock() {
    if(!active)return false;
    if(current()) {body.append(preview);preview.hidden=false;}
    return true;
  }
  function mode(next) {
    if(next===active)return;
    if(next)workspaceY=window.scrollY;
    const was=active;active=next;
    dashboard.classList.toggle('cld-enabled',active);root.hidden=!active;workspace.setAttribute('aria-pressed',String(!active));diagram.setAttribute('aria-pressed',String(active));
    if(active){
      void connectionStatus?.refresh();
      const name=current()||selected;
      if(name)open(name);else overview(false);
    }else{
      restore();if(crm) dashboard.append(crm.panel);
      if(was && selected && !current()) showExtra(selected);
      window.scrollTo(0,workspaceY);
    }
  }
  function overview(refocus) {
    const old=selected; selected=''; reset(); extra.hidden=true; if(crm){dashboard.append(crm.panel);crm.panel.hidden=true;}
    head.hidden=false;atlas.hidden=false;focus.hidden=true;paintMap();
    root.scrollTo(...atlasScroll);
    if(refocus)([...atlas.querySelectorAll('[data-name]')].find(n=>n.dataset.name===old&&!n.hidden)||query).focus();
  }
  function routeTarget(name) {
    if(mapFeatures.has(name))return open(name);
    if(!active)mode(true);overview(false);query.value=name;paintMap();query.focus();
  }
  const toolPanels=new Map();
  function showExtra(name) {
    const f=mapFeatures.get(name); if(!f)return;
    if(name!==stickyFeature && extra.contains(noteEditor)) noteEditor.remove();
    if(name==='Optional CRM' && crm){extra.hidden=true; (active?body:dashboard).append(crm.panel);crm.open();return;}
    extra.hidden=false;(active?body:dashboard).append(extra);extra.replaceChildren();
    if(name===stickyFeature){paintNotes();return;}
    let panel=toolPanels.get(name);
    if(!panel){
      panel=el('section');
      if(mountReviewTool(panel,name,{surface,invoke,otherSurface:handoff,openFeature:open}))toolPanels.set(name,panel);
    }
    if(toolPanels.has(name)){extra.append(panel);extra.scrollIntoView({block:'nearest'});return;}
    extra.append(el('h3',name),el('p',f.status==='Experiment'?'Release experiment · Planned for a future build.':'Planned feature · This workflow is on the ChangeLens roadmap.'));
    if(!active)extra.scrollIntoView({block:'center'});
  }
  function open(name,detail) {
    const f=mapFeatures.get(name);if(!f || f.status === 'internal')return;
    if(selected!==stickyFeature && name===stickyFeature && mapFeatures.has(selected))draftTarget=selected;
    selected=name;extra.hidden=true;
    if(active) {
      if(!atlas.hidden)atlasScroll=[root.scrollLeft,root.scrollTop];
      head.hidden=true;atlas.hidden=true;focus.hidden=false;
      root.scrollTo(0,0);
      windowTitle.textContent=name;body.replaceChildren();
      trail.replaceChildren(button('← Feature map',()=>overview(true)),el('small',f.part.title));
      const steps=el('div',null,'cld-steps');
      for(const p of (mapParts.indexOf(f.part)<5?mapParts.slice(0,5):mapParts.slice(5))){const b=button(p.title,()=>routeTarget(p.title),'cld-step');b.prepend(diagramIcon(p.id));b.dataset.category=p.id;b.setAttribute('aria-pressed',String(p===f.part));steps.append(b);}
      const branch=el('div',null,'cld-branch');
      const node=el('strong',name);node.prepend(diagramIcon(f.part.id));addConnectionDot(node,name);branch.append(node);
      const branches=el('div',null,'cld-links');
      const links = name === 'Replay a resolved incident'
        ? [{ title: 'Release Readiness Dashboard', reason: 'Compare the recorded candidate with the current release target' }]
        : relatedFeatures(name);
      for(const link of links.slice(0,2)){
        const child=button(link.title,()=>open(link.title));child.title=link.reason;addConnectionDot(child,link.title);branches.append(child);
      }
      if(branches.children.length)branch.append(branches);
      const connection=connectionStatus && diagramConnection(name,connectionRows);
      if (connection && openConnection) {
        const action=connectionAction(connection);
        const setup=button(action.label,()=>openConnection(action,name),'cld-connection-action');
        const controls=el('div',null,'cld-connection-controls');
        controls.append(el('small',connection.status,'cld-connection-state'),setup);
        branch.insertBefore(controls,branches.parentElement===branch?branches:null);
      }
      trail.append(steps,branch);
      if(f.details?.length) {
        const tools=el('details',null,'cld-actions');tools.append(el('summary','Feature actions · '+f.details.length));
        for(const d of f.details)tools.append(button(d.name+' · '+d.surface,()=>open(name,d)));
        trail.append(tools);
      }
      paintSide();paintActivity();
    }
    if(f.project||f.issue) {activate(name,detail);if(active)dock();}
    else {reset();showExtra(name);}
    if(active && !detail) {windowHead.tabIndex=-1;windowHead.focus({preventScroll:true});}
    if(name===stickyFeature&&!active)extra.scrollIntoView({block:'center'});
  }
  function paintSide(){
    side.replaceChildren(el('small',surface==='issue'?'Jira work item':'Jira project'),el('h3',projectKey||'Change context'));
    if(contextError)side.append(el('p',contextError),button('Retry',loadContext));
    if(surface==='project'&&issueOptions.length){
      const choose=el('select');choose.append(new Option('Choose a Jira issue',''));
      for(const it of issueOptions)choose.append(new Option(it.key,it.key));
      choose.value=issueKey;choose.disabled=busy||!!text.value;
      choose.onchange=()=>{if(text.value||busy){choose.value=issueKey;return;}issueRequests.invalidate();issueKey=choose.value;reload();};side.append(label('Jira issue',choose));
    }
    const item=issueOptions.find(it=>it.key===issueKey);
    if(item) side.append(el('b',item.key),el('h2',item.summary),el('p',item.status),el('small','Assignee'),el('strong',item.assignee||'Unassigned'),el('small','Due date'),el('span',item.dueDate||'Unavailable'));
  }
  function paintActivity(){
    rail.replaceChildren(el('h3','Recent changes'),el('small',issueKey||'Select an issue'));
    if(!pageData){rail.append(el('p',loadError||(issueKey?'Loading Jira records…':'Choose a Jira issue for its history.')));}
    else{
      const history=(pageData.history||[]).flatMap(e=>e.changes.map(c=>({name:'Jira Change Timeline',context:c.field+' updated',author:e.author,created:e.created})));
      const events=[...pageData.notes.map(n=>({name:n.target,context:'Note pinned',author:n.author,created:n.created})),...(pageData.records||[]),...history].sort((a,b)=>Date.parse(b.created)-Date.parse(a.created));
      for(const e of events.slice(0,8)) {
        const item=el('div',null,'cld-event');item.append(el('small',e.author),button(e.name,()=>routeTarget(e.name)),el('span',e.context));rail.append(item);
      }
      if(pageData.history===null)rail.append(el('p','Jira field history unavailable.'));
      if(!events.length)rail.append(el('p','No recent entries found.'));
    }
    if(issueKey)rail.append(button('Refresh',reload));
  }
  function paintNotes(){
    extra.replaceChildren(el('h3','Shared sticky notes'));
    if(surface==='project' && !active){
      const select=el('select');select.append(new Option('Choose a Jira issue',''));for(const it of issueOptions)select.append(new Option(it.key,it.key));
      select.value=issueKey;select.disabled=busy||!!text.value;
      select.onchange=()=>{if(text.value||busy){select.value=issueKey;return;}issueRequests.invalidate();issueKey=select.value;reload();};extra.append(label('Jira issue',select));
    }
    if(!issueKey){extra.append(el('p',contextError||'Choose an available issue to pin or read notes.'),button('Refresh Jira context',loadContext));return;}
    if(editorOpen){extra.append(noteEditor);const cancel=button('Close editor',()=>{editorOpen=false;paintNotes();});cancel.disabled=busy;extra.append(cancel);}
    else extra.append(button('New note',()=>{editorOpen=true;if(!text.value)target.value=draftTarget||stickyFeature;paintNotes();text.focus();}));
    if(!pageData){extra.append(el('p',loadError||'Loading visible notes…'),button('Refresh',reload));return;}
    extra.append(el('small','Visible notes from the latest 100 Jira comments.'));
    for(const n of pageData.notes){
      const paper=el('details',null,'cld-paper');paper.append(el('summary',n.target+' · '+n.author),el('p',n.content),button(n.target+' ↗',()=>routeTarget(n.target)));extra.append(paper);
    }
    if(!pageData.notes.length)extra.append(el('p','No shared notes found for this issue.'));
  }
  async function saveNote() {
    if(busy||!issueKey)return;
    if(!text.value.trim()){message.textContent='Write a note first.';return;}
    const key=issueKey;busy=true;pin.disabled=true;text.disabled=true;target.disabled=true;paintSide();paintNotes();message.textContent='Saving to Jira…';
    try{
      const res=await invoke('saveDiagramSticky',{issueKey:key,target:target.value,content:text.value});
      if(res.status==='saved'){text.value='';editorOpen=false;message.textContent='';await reload();}
      else message.textContent=res.message||'Check Jira comments before retrying.';
    }catch{message.textContent='Could not confirm the save. Check Jira comments before retrying.';}
    finally{busy=false;text.disabled=false;target.disabled=false;pin.disabled=false;paintSide();if(selected===stickyFeature)paintNotes();}
  }
  async function reload(){
    const v=++version;pageData=null;loadError='';paintSide();paintActivity();if(selected===stickyFeature)paintNotes();if(!issueKey)return;
    try{const result=await issueRequests.invoke('getDiagramActivity',{issueKey});if(v===version)pageData=result;}
    catch{if(v===version)loadError='Could not read Jira records. Check access and refresh.';}
    if(v===version){paintActivity();if(selected===stickyFeature)paintNotes();}
  }
  async function loadContext(){
    contextError='';
    try{const ctx=await getContext();projectKey=ctx.extension?.project?.key||'';issueOptions=surface==='issue'?[await invoke('getIssueContext')]:(await invoke('getRecentIssues')).issues;issueKey=surface==='issue'?issueOptions[0].key:issueKey;await reload();}
    catch{contextError='Jira context unavailable.';paintSide();if(selected===stickyFeature)paintNotes();}
  }
  let started=false;
  function start(){if(!started){started=true;void loadContext();}}
  diagram.addEventListener('click',start);notesButton.addEventListener('click',start);
  query.addEventListener('input',paintMap);
  query.addEventListener('keydown',e=>{if(['Enter','ArrowDown'].includes(e.key)){e.preventDefault();const hit=atlas.querySelector('.cld-sub')||atlas.querySelector('.cld-leaf:not([hidden])');if(e.key==='Enter')hit?.click();else hit?.focus();}});
  root.addEventListener('keydown',e=>{
    if (e.key === 'Escape' && !focus.hidden && !e.defaultPrevented &&
        !e.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) {
      e.preventDefault();
      overview(true);
    }
    if(['ArrowDown','ArrowUp'].includes(e.key)&&atlas.contains(e.target)){
      const choices=[...atlas.querySelectorAll('button:not([hidden])')],ix=choices.indexOf(e.target);
      if(ix>=0){e.preventDefault();choices[ix+(e.key==='ArrowDown'?1:-1)]?.focus();}
    }
  });
  paintMap();root.hidden=true;focus.hidden=true;workspace.setAttribute('aria-pressed','true');diagram.setAttribute('aria-pressed','false');
  return {
    dock, leave:()=>mode(false), active:()=>active,
    connectionReturn(feature){
      if (!active) return null;
      const name=feature||selected;
      const search=query.value;
      const position=[root.scrollLeft,root.scrollTop];
      return ()=>{
        mode(true);
        if(name) {
          if(selected!==name || focus.hidden) open(name);
          windowHead.tabIndex=-1;
          windowHead.focus({preventScroll:true});
        } else {
          query.value=search;
          overview(false);
          root.scrollTo(...position);
          query.focus({preventScroll:true});
        }
      };
    },
    search:()=>{overview(false);query.focus();},
    openByName:name=>{start();open(name);},
    sync(name){
      if(active && name && name!==selected)open(name);
      if(!active){selected=name;extra.hidden=true;if(crm)crm.panel.hidden=true;}
    }
  };
}
