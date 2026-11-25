import {rehearsals,followupName} from '../release/rehearsals.js';
export function mountRehearsal(host,name,invoke,openFeature){
 const el=(t,text)=>{const n=document.createElement(t);if(text)n.textContent=text;return n;};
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
 let preview=null;
 const call=(action,data={})=>invoke('rehearsal',{feature:name,action,...data});
 async function load(){
   refresh.disabled=true;
   try{
     const [r,release]=await Promise.all([call('read'),name==='Rehearse rollout and rollback'?invoke('getReleaseReadiness').catch(()=>null):null]);output.replaceChildren();
     if(customer){
       account.replaceChildren(...r.accounts.map(a=>new Option(a.name,a.id)));
       deployment.replaceChildren(...r.deployments.map(d=>new Option(d.at+' · '+d.artifact,d.id)));
       if(!r.accounts.length)output.append(el('p','Link a CRM account to this issue.'));
       if(!r.deployments.length)output.append(el('p','No verified active deployment recorded.'));
       if(!r.replies.length)output.append(el('p','No customer-reported outcome recorded.'));
       for(const reply of r.replies){const b=el('button','Open customer reply · '+reply.at);b.onclick=async()=>{const {router,view}=await import('@forge/bridge');const ctx=await view.getContext();await router.open('/browse/'+encodeURIComponent(ctx.extension.issue.key)+'?focusedCommentId='+encodeURIComponent(reply.commentId));};output.append(b);}
     }else{
       if(!r.rows.length)output.append(el('p','No signed runs recorded for this issue.'));
       for(const row of r.rows){
         const article=el('article'),source=el('button','Open CI run');
         source.onclick=async()=>{const {router}=await import('@forge/bridge');await router.open(row.source);};
         article.append(el('h4',row.result),el('p',row.reference+' · '+row.at));
         const list=el('ol');for(const step of row.steps){
           const li=el('li',step.stage+' · '+step.result+' · '+step.commits.join(' / ')+(step.artifact?' · '+step.artifact:''));
           const subject=release?.artifact?.subject;
           if(release?.approval&&subject&&step.artifact===subject.artifact&&step.commits.includes(subject.commit)){
             const passport=el('button','View matching release passport');passport.onclick=()=>openFeature('Artifact-Bound Release Passport');li.append(passport);
           }
           list.append(li);
         }
         article.append(list,source);output.append(article);
       }
     }
     if(r.partial)output.append(el('small','Showing a limited history.'));
   }catch(e){status.textContent=e.message||'Records unavailable. Check access.';}finally{refresh.disabled=false;}
 }
 watch.onclick=async()=>{watch.disabled=true;try{await call('watch',{accountId:account.value});status.textContent='Deployment reminder enabled for this account.';}catch(e){status.textContent=e.message;}finally{watch.disabled=false;}};
 form.onsubmit=async e=>{
  e.preventDefault();if(!message.value.trim()){status.textContent=customer?'Enter the customer update.':'Paste the signed CI report.';return;}
  const draft=JSON.stringify([account.value,deployment.value,message.value]);
  if(customer&&preview!==draft){preview=draft;status.textContent='Send to the verified reporter for '+(account.selectedOptions[0]?.text||'this account')+': '+message.value;submit.textContent='Confirm and send email';return;}
  submit.disabled=true;
  try{await call(customer?'publish':'import',{accountId:account.value,eventId:deployment.value,text:customer?message.value:undefined,token:customer?undefined:message.value});message.value='';status.textContent=customer?'Provider accepted the update.':'Verified run saved.';await load();}
  catch(err){status.textContent=err.message||'Could not save.';}finally{preview=null;submit.textContent=customer?'Review email':'Save verified run';submit.disabled=false;}
 };
 const related={'Replay a resolved incident':'Jira Change Timeline','Rehearse rollout and rollback':'Artifact-Bound Release Passport','Rehearse a customer promise':'Consumer Readiness','Test two changes together':'Bitbucket Pipelines Test Evidence',[followupName]:'Optional CRM'}[name];
 const source=el('button','Open '+related);source.type='button';source.onclick=()=>openFeature(related);host.append(source);
 refresh.onclick=load;void load();
}
