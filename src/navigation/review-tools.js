import {openPublicUrl,publicUrl} from './dom-utils.js';
import {rehearsals,followupName} from '../release/rehearsals.js';
import {mountRehearsal} from './rehearsal-ui.js';
export const reviewTools = {
 'Exception expiry follow-up':'issue',
 'Ask affected teams':'issue',
 'Customer journey map with test results':'issue',
 'Grouped reviewer action inbox':'both',
 'Jira-to-reporter email':'issue',
 'Email replies to existing Jira issues':'issue',
 'Pin a Confluence whiteboard decision':'issue',
 'Confluence page-change alerts':'issue',
 'Environment and deployed-build lookup':'issue',
 'Readiness at planned deployment time':'issue',
 'Decision-linked evidence re-review':'issue',
 'Interactive dependency map and service scorecards':'issue',
 'Operational analytics':'project'
};
export function forecast(release, when) {
 const time=Date.parse(when), hours=release.maxAgeHours;
 if (!Number.isFinite(time)) throw Error('Choose the planned deployment date and time.');
 const sources=[['Bitbucket test run',release.ci?.completedAt]];
 if(release.passportEnabled)sources.push(['Build attestation',release.artifact?.builtAt]);
 return sources.map(([source,at])=>{
   const expires=Number.isFinite(hours)&&hours>0?Date.parse(at)+hours*3600000:NaN;
   return [source,Number.isFinite(expires)?new Date(expires).toISOString():'Unavailable',!Number.isFinite(expires)?'Unknown':time>=expires?'Expires before or at deployment':'Within age limit'];
 });
}
export function deployedBuild(release,outcomes,environment) {
 const expected=release.approval && release.artifact?.subject?.environment===environment ? release.artifact.subject.artifact : null;
 const rows=outcomes.rows.filter(r=>r.kind==='deployment'&&r.subject?.environment===environment);
 return rows.map(r=>[r.at,r.state,r.subject.artifact,expected??'No current approved artifact',r.state==='rolled-back'?'Rollback recorded':!expected?'Unknown':expected===r.subject.artifact?'Match':'Mismatch',r.runUrl||'Source URL unavailable']);
}
function node(tag,value){const e=document.createElement(tag);if(value!=null)e.textContent=value;return e;}
export function mountReviewTool(container,name,{surface,invoke,otherSurface,openFeature}){
 const experiment=Object.hasOwn(rehearsals,name)||name===followupName;
 const required=experiment?'issue':name==='Forge LLM release brief'?'issue':reviewTools[name];if(!required)return false;
 const title=node('h3',name);container.append(title);
 if(required!=='both'&&surface!==required){const b=node('button',required==='project'?'Open project page':'Choose Jira issue');b.onclick=()=>otherSurface(name);container.append(b);return true;}
 if(experiment){mountRehearsal(container,name,invoke,openFeature);return true;}
 const field=node('input'),go=node('button','Refresh'),out=node('div');
 if(name==='Forge LLM release brief'){
   const explain=node('button','Explain this release');
   out.setAttribute('aria-live','polite');
   explain.onclick=async()=>{
     explain.disabled=true;out.textContent='Reading current release evidence…';
     try{
       const brief=await invoke('explainRelease');
       out.replaceChildren(node('p',brief.mode==='ai'?'AI-prioritized evidence':brief.mode==='disabled'?'AI is off. Showing current release evidence.':'AI unavailable. Showing current release evidence.'));
       for(const item of brief.rows){
         const section=node('section'),link=node('button',item.sourceLabel);
         link.onclick=async()=>{try{const {router}=await import('@forge/bridge');await router.open(item.url);}catch{out.append(node('p','Could not open the source.'));}};
         section.append(node('h4',item.label),node('p',item.text),link);out.append(section);
       }
     }catch{out.textContent='Could not read release evidence. Check issue access and try again.';}
     finally{explain.disabled=false;}
   };
   container.append(explain,out);return true;
 }
 if(name==='Exception expiry follow-up'){
   const toggle=node('button','Enable follow-up'),status=node('p');let enabled=false;
   async function settings(payload){toggle.disabled=true;go.disabled=true;try{const data=await invoke('exceptionSettings',payload);enabled=data.enabled;toggle.textContent=enabled?'Disable follow-up':'Enable follow-up';status.textContent=(enabled?'Enabled':'Off')+' · Notifications go to the subscribed issue assignee.';out.replaceChildren(...data.rows.map(r=>node('p',r.reference+' · '+r.due)));if(!data.rows.length)out.append(node('p','No open exceptions in the reviewed records.'));if(data.partial)out.append(node('p','Partial comment history.'));}catch(e){status.textContent=e.message;}finally{go.disabled=false;toggle.disabled=false;}}
   toggle.onclick=event=>{if(event.isTrusted === true)return settings({enabled:!enabled});};go.onclick=()=>settings({});container.append(status,toggle,go,out);void settings({});return true;
 }
 const kind={'Ask affected teams':'question','Customer journey map with test results':'journey','Grouped reviewer action inbox':'blocker'}[name];
 const choice=node('select'),text=node('textarea'),feedback=node('p');
 function addField(caption,control){const l=node('label',caption);l.append(control);container.append(l);}
 async function submit(button,payload){button.disabled=true;try{await invoke('saveTeamAction',payload);feedback.textContent='Record saved.';text.value='';await refresh();}catch(e){feedback.textContent=e.message;}finally{button.disabled=false;}}
 if(kind&&surface==='issue'){
   if(kind==='question')addField('Linked consumer and owner',choice);
   if(kind==='blocker')addField('Shared blocker Jira key',field);
   addField(kind==='question'?'Question for consumer owner':kind==='journey'?'Customer journey step covered by the current CI run':'Reason this change is blocked',text);
   const save=node('button',kind==='question'?'Ask owner':kind==='journey'?'Link step to current run':'Add to reviewer inbox');
   save.onclick=()=>submit(save,{kind,key:kind==='question'?choice.value:field.value.trim().toUpperCase(),text:text.value});container.append(save);
 }else if(kind==='blocker')container.append(node('p','Link a blocker from this feature on a Jira issue. Changes sharing that Jira source appear together.'));
 if(kind)container.append(feedback);
 if(name==='Jira-to-reporter email'){
   const message=node('textarea'),l=node('label','Customer-visible update for the verified intake sender');l.append(message);
   const publish=node('button','Send customer email');publish.onclick=async()=>{publish.disabled=true;try{await invoke('publishReporterUpdate',{text:message.value});out.textContent='Postmark accepted the update.';message.value='';}catch(e){out.textContent=e.message;}finally{publish.disabled=false;}};container.append(l,publish,out);return true;
 }
 if(name==='Email replies to existing Jira issues'){
   go.onclick=async()=>{go.disabled=true;try{const state=await invoke('emailThreadStatus');out.textContent=!state.configured?'Outbound correspondence needs administrator setup.':state.linked?'Verified thread linked. Reply to the acknowledgement to add a Jira comment.':'No verified email thread linked to this issue.';}catch(e){out.textContent=e.message;}finally{go.disabled=false;}};
   container.append(go,out);void go.onclick();return true;
 }
 const confluence=name.includes('Confluence'),board=name.startsWith('Pin a');
 if(confluence){
   const summary=node('textarea'),owner=node('input');
   for(const [caption,input] of (board?[['Whiteboard URL',field],['Decision to share on this issue',summary],['Decision owner',owner]]:[['Reviewed page ID',field]])){
     const label=node('label',caption);label.append(input);container.append(label);
   }
   const save=node('button',board?'Pin decision to this issue':'Record current page version');
   const feedback=node('p');feedback.setAttribute('role','status');
   let preview=null;
   save.onclick=async()=>{const draft=JSON.stringify([field.value,owner.value,summary.value]);
     if(board&&draft!==preview){preview=draft;feedback.textContent='Visible to people who can browse this Jira issue: '+summary.value+' · Owner: '+owner.value;save.textContent='Confirm and share decision';return;}
     preview=null;save.textContent=board?'Pin decision to this issue':'Record current page version';
     save.disabled=true;try{await invoke('saveReviewLink',{kind:board?'board':'page',url:field.value,pageId:field.value.trim(),summary:summary.value,owner:owner.value});feedback.textContent='Saved.';await refresh();}catch(e){feedback.textContent=e.message;}finally{save.disabled=false;}};
   container.append(save,feedback);
 }
 if(name.startsWith('Readiness at')){field.type='datetime-local';const l=node('label','Planned deployment time (local)');l.append(field);container.append(l);}
 if(name.startsWith('Environment')){const l=node('label','Environment');field.placeholder='Configured environment';l.append(field);container.append(l);}
 container.append(go,out);
 function table(headers,rows){const t=node('table');const header=t.createTHead().insertRow();headers.forEach(h=>header.append(node('th',h)));const body=t.createTBody();for(const values of rows){const row=body.insertRow();for(const value of values){const cell=row.insertCell();if(publicUrl(value)){const link=node('a','Open source');link.href=value;link.target='_blank';link.rel='noopener noreferrer';cell.append(link);}else cell.textContent=value??'Unknown';}}out.append(t);}
 async function refresh(){
   go.disabled=true;out.textContent='Loading current source records…';
   try {
     if(kind){
       const data=await invoke('teamActionView',{kind});out.replaceChildren();
       if(kind==='question'){
         choice.replaceChildren(...data.candidates.map(c=>new Option(c.key+' · '+c.owner,c.key)));
         for(const q of data.questions){out.append(node('h4',q.provider+' → '+q.consumer),node('p',q.text),node('p',q.answer?'Owner reply · '+q.answer.text:'Awaiting owner reply'));
           if(q.canAnswer&&!q.answer){const reply=node('textarea');reply.setAttribute('aria-label','Reply with evidence reference');const send=node('button','Record owner reply');send.onclick=()=>submit(send,{kind:'answer',id:q.id,text:reply.value});out.append(reply,send);}
         }if(!data.questions.length)out.append(node('p','No visible questions.'));
       }else if(kind==='journey'){
         table(['Journey step','Commit','Evidence status','CI step tests','Source'],data.rows.map(r=>[r.step,r.commit,r.result,r.counts? r.counts.passed+' passed / '+r.counts.failed+' failed / '+r.counts.total+' total':'Unknown',r.url]));
         out.append(node('p','Each step is linked by a team member. Counts come from the linked Bitbucket test step. Each journey mapping is team-reported. A changed release target needs new evidence.'));
       }else{
         for(const g of data.groups){out.append(node('h4',g.key+' · '+g.owner));for(const c of g.changes){const b=node('button',c.key+' · '+c.text);b.onclick=async()=>{const {router}=await import('@forge/bridge');await router.open('/browse/'+encodeURIComponent(c.key));};out.append(b);}}
         if(!data.groups.length)out.append(node('p','No shared blockers visible.'));
       }
       if(data.partial)out.append(node('p','Partial coverage.'));
     }else if(confluence){
       const result=await invoke('listReviewLinks',{kind:board?'board':'page'});out.replaceChildren();
       for(const record of result.rows){
         const h=node('h4',board?record.summary:record.title);out.append(h,node('p',board?'Owner · '+record.owner:('Reviewed v'+record.reviewed+' · '+(record.current==null?'Current version unavailable':record.current===record.reviewed?'Version unchanged':'Changed to v'+record.current))));
         const link=node('button',board?'Open whiteboard':'Inspect page history');
         link.onclick=async()=>{try{const {router}=await import('@forge/bridge');await router.open(board?record.path:'/wiki/pages/viewpreviousversions.action?pageId='+encodeURIComponent(record.pageId));}catch{out.append(node('p','Open the source in Confluence.'));}};out.append(link);
         if(board&&record.id){
           if(record.review)out.append(node('p',record.review.outcome+' · '+record.review.at+' · '+record.review.actor));
           else for(const outcome of ['Reviewed','Needs follow-up']){
             const action=node('button',outcome);action.onclick=async()=>{action.disabled=true;try{await invoke('saveReviewLink',{kind:'review',id:record.id,outcome});await refresh();}catch(e){out.append(node('p',e.message));}finally{action.disabled=false;}};out.append(action);
           }
         }
       }
       if(!result.rows.length)out.append(node('p','No sources recorded on this issue.'));
       if(result.partial)out.append(node('p','Partial source list.'));
     }else if(name==='Operational analytics'){
       const r=await invoke('getProjectReport',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'});
       out.replaceChildren(node('p','Checked '+r.at+' · '+r.rows.length+' visible issues · '+r.checklistCoverage+' checklists inspected'+(r.complete?'':' · Partial search')));
       table(['Measure','Current','Saved baseline'],[['Blocked checklists',r.blockedCount,r.baseline?.blockedCount],['Checklist coverage',r.checklistCoverage,r.baseline?.checklistCoverage],...Object.entries(r.counts||{}).filter(([,v])=>typeof v==='number').map(([k,v])=>[k,v,r.baseline?.counts?.[k]])]);
       const trends=await invoke('getOperationalTrends');out.append(node('h4','Recorded review trends'),node('p',trends.inspected+' issue histories inspected'+(trends.partial?' · Partial coverage':'')));
       table(['UTC date','Reviews','Blocked','Unknown','Freshness concerns','Request to next review (min)'],trends.days.map(d=>[d.date,d.reviews,d.blocked,d.unknown,d.freshnessConcerns,d.requestToReviewMinutes.join(', ')||'No matched request']));
       if(!trends.days.length)out.append(node('p','No structured checklist snapshots in this sample.'));
     }else if(name.startsWith('Interactive dependency')){
       const r=await invoke('getConsumerReadiness');out.replaceChildren(node('p','Select a linked consumer to inspect its scorecard. Coverage is limited to accessible linked issues.'));
       for(const item of r.rows){
         const card=node('details'),sources=node('div'),load=node('button','Load PR and compatibility evidence');
         card.append(node('summary','↳ '+item.key+' · '+(item.summary||'Unavailable')),node('p',[item.impact||'Unknown impact',item.owner||'Owner unavailable',item.readiness||'Unknown readiness',item.pacticipant||'No Pact participant'].join(' · ')),load,sources);out.append(card);
         load.onclick=async()=>{load.disabled=true;sources.textContent='Checking sources…';
           const [graph,release]=await Promise.allSettled([invoke('getServiceSources',{key:item.key}),invoke('getReleaseReadiness')]);
           sources.replaceChildren();const prs=graph.value?.requests||[],contracts=(release.value?.pact?.rows||[]).filter(row=>row.issueKey===item.key);
           for(const entry of [...prs,...contracts]){const source=entry.url||entry.link;const b=node('button',(entry.name||'Source')+' · '+(entry.status||'Unknown'));b.disabled=!source;b.onclick=async()=>{const {router}=await import('@forge/bridge');await openPublicUrl(router,source);};sources.append(b);}
           if(!prs.length)sources.append(node('p',graph.value?.message||'No accessible indexed PRs returned.'));
           if(!contracts.length)sources.append(node('p','No accessible Pact result for this consumer.'));
           load.disabled=false;
         };
       }if(!r.rows.length)out.append(node('p','No visible consumer candidates.'));
     }else{
       const r=await invoke('getReleaseReadiness');out.replaceChildren();
       if(name.startsWith('Readiness at')){
         table(['Source','Expires (UTC)','At selected time','Issue owner'],forecast(r,field.value).map(row=>[...row,r.owner||'Unknown']));out.append(node('p','Current readiness: '+r.status+'. Future consumer and external source changes remain unknown.'));
       }else if(name.startsWith('Environment')){
         const env=field.value.trim()||r.environment;if(!env)throw Error('Enter the deployment environment.');
         field.value=env;const events=await invoke('getReleaseOutcomes');const rows=deployedBuild(r,events,env);
         if(rows.length)table(['Recorded','State','Recorded digest','Current approved digest','Comparison','Run'],rows);
         out.append(node('p',rows.length?(events.partial?'Partial signed event history.':'Signed event history for this issue.'):'No signed deployment record for this environment.'));
       }else{
         out.append(node('p',r.approval?'Current evidence matches an approved snapshot.':r.priorApproval?'Re-review required. The current evidence differs from prior approval.':'No matching approval found.'),node('p','Current evidence fingerprint · '+(r.digest||'Unknown')));
         const history=await invoke('exportReleaseApprovals');
         table(['Approval time','Approved commit','Current commit','Approved artifact','Current artifact'],history.rows.map(a=>[a.at,a.snapshot.target?.commit,r.target?.commit,a.snapshot.artifact?.subject?.artifact,r.artifact?.subject?.artifact]));
       }
     }
   }catch(e){out.append(node('p',e.message||'Source unavailable. Check access and retry.'));if(out.firstChild?.nodeType===3)out.firstChild.remove();}
   finally{go.disabled=false;}
 }
 go.onclick=refresh;if(field.type!=='datetime-local')void refresh(); return true;
}
