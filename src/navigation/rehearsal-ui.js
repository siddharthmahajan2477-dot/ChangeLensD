import { setDisplayText, checkTitle, readableTimes } from './display-values.js';
import { incidentProofLabel, incidentProofStatus, proofStatus } from '../release/proof-status.js';
import { criterionReceipt } from '../release/criterion-receipt.js';
import {rehearsals,followupName} from '../release/rehearsals.js';
export function mountRehearsal(host,name,invoke,openFeature){
 const el=(t,text)=>{const n=document.createElement(t);if(text)setDisplayText(n,text);return n;};
 const status=el('p');status.setAttribute('role','status');
 const output=el('div'),form=el('form'),refresh=el('button','Refresh records');
 refresh.type='button';host.append(form,status,refresh,output);
 const customer=name===followupName;
 const account=el('select'),deployment=el('select'),message=el('textarea');
 function field(label,input){const l=el('label',label);l.append(input);form.append(l);}
 const submit=el('button',customer?'Review email':'Save verified run');
 const watch=el('button','Notify me after verified deployment');watch.type='button';
 if(customer){field('Linked customer account',account);form.append(watch);field('Verified deployment',deployment);field('Customer-visible update',message);}
 else{form.append(el('p',rehearsals[name].guide),el('p','Run the ChangeLens rehearsal runner in CI, then paste the signed report from its output artifact.'));field('Signed CI report',message);}
 form.append(submit);
 const incident = name === 'Replay a resolved incident';
 const proof = el('section');
 if (incident) {
   proof.setAttribute('aria-label', 'Current criterion verdicts');
   const panel = el('div');
   panel.className = 'workspace-incident-review';
   function section(label, ...content) {
     const details = el('details');
     details.append(el('summary', label), ...content);
     return details;
   }
   const currentProof = section('Acceptance criteria and proof', proof);
   currentProof.open = true;
   panel.append(
     currentProof,
     section('Import signed CI report', form),
     section('Recorded run history', refresh, output),
     status
   );
   host.append(panel);
 }
 function paintCriteria(checklist, release, history) {
   proof.replaceChildren();
   if (checklist?.status !== 'found') {
     proof.append(el('p', checklist?.status === 'none' ? 'Save a checklist to review its criteria here.' : 'Current checklist unavailable. Review its saved state.'));
   } else if (!release) {
     proof.append(el('p', 'Release target unavailable. Refresh after checking access.'));
   } else {
     if (release.target) proof.append(el('p', 'Current candidate · ' + release.target.commit));
     checklist.checks.forEach((check, index) => {
       const receipt = criterionReceipt({...check, id:String(index + 1)}, checklist, release, history, { includeProof: true });
       const card = el('article');
       const state = incidentProofStatus([receipt], release.maxAgeHours);
       card.append(el('h4', checkTitle(check.name)),
         el('strong', incidentProofLabel([{ ...receipt, name: check.name }], release.maxAgeHours, checkTitle)));
       card.append(el('p', state === proofStatus.verified
         ? 'This test failed on the bug, passed on the fix, and passed on the candidate.'
         : receipt.proof && state === proofStatus.unavailable
           ? 'Current proof is unavailable. Check the stored run timestamp and project evidence age window.'
           : receipt.reason));
       if (receipt.verdict === 'No test linked' || receipt.verdict === 'Result not received') {
         const recovery = receipt.recovery;
         const fix = el('button', recovery === 'import' ? 'Open signed report import' :
           recovery === 'target' ? 'Open release readiness' :
           recovery === 'signer' ? 'Open release setup' : 'Open saved review checklist');
         fix.type = 'button';
         fix.onclick = () => {
           if (recovery === 'import') { form.closest('details').open = true; message.focus(); }
           else if (recovery === 'target') openFeature('Release Readiness Dashboard');
           else if (recovery === 'signer') openFeature('Guided Release Readiness Setup');
           else openFeature('Saved Review Checklists');
         };
         card.append(fix);
       }
       if (receipt.proof) {
         const stages = el('ol');
         const labels = ['Known-bad version', 'Fix', 'Candidate'];
         const results = { pass: 'Passed', fail: 'Failed', untested: 'Not tested', conflict: 'Merge conflict' };
         receipt.proof.steps.forEach((step, position) => {
           stages.append(el('li', labels[position] + ' · ' + (results[step.result] ?? 'Unavailable')));
         });
         card.append(stages);
       }
       if (receipt.source) {
         const source = el('button', 'Open matching pipeline run');
         source.type = 'button';
         source.onclick = async () => {
           try { const {router} = await import('@forge/bridge'); await router.open(receipt.source); }
           catch { status.textContent = 'Could not open the pipeline run.'; }
         };
         card.append(source);
       }
       if (receipt.proof) {
         const { binding, suite, steps } = receipt.proof;
         const details = el('details');
         details.append(el('summary', 'Signed report details'), el('p', 'Checklist snapshot · ' + binding.snapshotId),
           el('p', 'Criterion position · ' + binding.checkId), el('p', 'Reviewed suite SHA-256 · ' + suite),
           el('p', 'Bitbucket run UUID · ' + binding.runId));
         for (const step of steps) details.append(el('p', step.stage + ' commit · ' + step.commits.join(' / ')));
         card.append(details);
       }
       proof.append(card);
     });
   }
   const edit = el('button', 'Open saved review checklist');
   edit.type = 'button';
   edit.onclick = () => openFeature('Saved Review Checklists');
   proof.append(edit);
 }
 let loadSequence = 0;
 let preview=null;
 const call=(action,data={})=>invoke('rehearsal',{feature:name,action,...data});
 async function load(){
   const sequence = ++loadSequence;
   refresh.disabled=true;
   if (incident) proof.replaceChildren(el('p', 'Loading current criteria…'));
   try{
     const [r,release,checklist]=await Promise.all([
       call('read'),
       incident || name==='Rehearse rollout and rollback' ? invoke('getReleaseReadiness').catch(()=>null) : null,
       incident ? invoke('getCurrentChecklist').catch(()=>null) : null
     ]);
     if (sequence !== loadSequence) return;
     const expandedRuns = new Set(
       Array.from(output.querySelectorAll('details[open]'), run => run.dataset.run)
     );
     output.replaceChildren();
     if (incident) paintCriteria(checklist, release, r);
     if(customer){
       account.replaceChildren(...r.accounts.map(a=>new Option(a.name,a.id)));
       deployment.replaceChildren(...r.deployments.map(d=>new Option(readableTimes(d.at,true)+' · '+d.artifact,d.id)));
       if(!r.accounts.length)output.append(el('p','Link a CRM account to this issue.'));
       if(!r.deployments.length)output.append(el('p','No verified active deployment recorded.'));
       if(!r.replies.length)output.append(el('p','No customer-reported outcome recorded.'));
       for(const reply of r.replies){const b=el('button','Open customer reply · '+reply.at);b.onclick=async()=>{const {router,view}=await import('@forge/bridge');const ctx=await view.getContext();await router.open('/browse/'+encodeURIComponent(ctx.extension.issue.key)+'?focusedCommentId='+encodeURIComponent(reply.commentId));};output.append(b);}
     }else{
       if(!r.rows.length)output.append(el('p','No signed runs recorded for this issue.'));
       for(const row of r.rows){
         const article = el(incident ? 'details' : 'article');
         const source = el('button', 'Open CI run');
         const actions = el('div');
         actions.className = 'workspace-rehearsal-actions';
         source.type = 'button';
         actions.append(source);
         if (incident) {
           article.dataset.run = JSON.stringify([row.source, row.at, row.reference]);
           article.open = expandedRuns.has(article.dataset.run);
         }
         source.onclick=async()=>{const {router}=await import('@forge/bridge');await router.open(row.source);};
         article.append(el(incident ? 'summary' : 'h4', row.result), el('p', row.reference + ' · ' + row.at));
         if (name === 'Replay a resolved incident' && row.protocol === 'incident-assertion-v1') {
           const candidate = row.steps.find(step => step.stage === 'candidate');
           const explanations = {
             'Controls inconclusive': 'The check did not distinguish the original failure from the known fix. Review the control runs.',
             'Inconclusive': 'A stage could not complete the reviewed assertion. Inspect the run before relying on this result.',
             'Regression reproduced on candidate': 'The reviewed assertion reproduced the failure on this candidate. Review the failing run.',
             'Candidate passed regression check': 'The check reproduced the original failure and passed on the fixed and candidate commits.'
           };
           article.append(el('p', explanations[row.result]), el('p', 'Recorded candidate · ' + candidate.commits[0]));
         }
         const list=el('ol');for(const step of row.steps){
           const li=el('li',step.stage+' · '+step.result+' · '+step.commits.join(' / ')+(step.artifact?' · '+step.artifact:''));
           const subject=release?.artifact?.subject;
           if(release?.approval&&subject&&step.artifact===subject.artifact&&step.commits.includes(subject.commit)){
             const passport=el('button','View matching release passport');passport.onclick=()=>openFeature('Artifact-Bound Release Passport');li.append(passport);
           }
           list.append(li);
         }
         article.append(list);
         if (incident && row.protocol === 'incident-assertion-v1') {
           const review = el('button', 'Review release readiness');
           review.type = 'button';
           review.onclick = () => openFeature('Release Readiness Dashboard');
           actions.append(review);
         }
         article.append(actions);
         output.append(article);
       }
     }
     if(r.partial)output.append(el('small','Showing a limited history.'));
   }catch(e){
     if (sequence === loadSequence) {
       if (incident) proof.replaceChildren(el('p', 'Current proof unavailable. Refresh records to retry.'));
       status.textContent=e.message||'Records unavailable. Check access.';
     }
   }finally{if(sequence === loadSequence) refresh.disabled=false;}
 }
 watch.onclick=async()=>{watch.disabled=true;try{await call('watch',{accountId:account.value});status.textContent='Deployment reminder enabled for this account.';}catch(e){status.textContent=e.message;}finally{watch.disabled=false;}};
 form.onsubmit=async e=>{
  e.preventDefault();if(!message.value.trim()){status.textContent=customer?'Enter the customer update.':'Paste the signed CI report.';return;}
  const draft=JSON.stringify([account.value,deployment.value,message.value]);
  if(customer&&preview!==draft){preview=draft;status.textContent='Send to the verified reporter for '+(account.selectedOptions[0]?.text||'this account')+': '+message.value;submit.textContent='Confirm and send email';return;}
  submit.disabled=true;
  try{const result=await call(customer?'publish':'import',{accountId:account.value,eventId:deployment.value,text:customer?message.value:undefined,token:customer?undefined:message.value});if(result?.blocked){status.textContent='Customer update blocked. Verify the deployment before retrying. Jira notification: '+result.notification;return;}message.value='';status.textContent=customer?'Provider accepted the update.':'Verified run saved.';await load();}
  catch(err){status.textContent=err.message||'Could not save.';}finally{preview=null;submit.textContent=customer?'Review email':'Save verified run';submit.disabled=false;}
 };
 const related={'Replay a resolved incident':'Jira Change Timeline','Rehearse rollout and rollback':'Artifact-Bound Release Passport','Rehearse a customer promise':'Consumer Readiness','Test two changes together':'Bitbucket Pipelines Test Evidence',[followupName]:'Optional CRM'}[name];
 const source=el('button','Open '+related);source.type='button';source.onclick=()=>openFeature(related);host.append(source);
 refresh.onclick=load;void load();
}
