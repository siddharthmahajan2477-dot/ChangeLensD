/** Mount inside the Jira project page. No input or result is rendered as HTML. */
export function mountExistingIssueLookup(container, invoke, router) {
  if (!container || typeof invoke !== 'function' || typeof router?.open !== 'function') throw new TypeError('A container and Forge bridge are required.');
  const title=document.createElement('h2'); title.textContent='Open an existing Jira work item';
  const info=document.createElement('p'); info.textContent='If a report already created a Jira work item, enter its key. No new parent work item will be created. Email origin is not verified.';
  const label=document.createElement('label'); label.textContent='Jira work item key';
  const input=document.createElement('input'); input.maxLength=66; input.autocomplete='off'; label.append(input);
  const lookup=document.createElement('button'); lookup.type='button'; lookup.textContent='Find work item';
  const message=document.createElement('p'); message.setAttribute('role','status'); message.setAttribute('aria-live','polite');
  const result=document.createElement('div');
  container.append(title,info,label,lookup,message,result);
  let generation=0;
  input.addEventListener('input',()=>{ generation++; result.replaceChildren(); message.textContent=''; });
  lookup.addEventListener('click',async()=>{
    const query=input.value.trim(); const request=++generation; result.replaceChildren();
    if (!/^[A-Za-z][A-Za-z0-9_]{0,49}-[1-9]\d{0,14}$/.test(query)) {message.textContent='Enter a valid Jira work item key.'; return;}
    lookup.disabled=true; message.textContent='Checking Jira access…';
    try {
      const data=await invoke('lookupReportedIssue',{issueKey:query});
      if (request!==generation) return;
      if(data.status!=='found') {message.textContent=data.message || 'Work item unavailable.';return;}
      const summary=document.createElement('p'); summary.textContent=`${data.issue.key} — ${data.issue.summary || 'Summary unavailable'} · Status: ${data.issue.status || 'Unknown'} · Owner: ${data.issue.assignee || 'Unassigned or unavailable'} · Attachments: ${data.issue.attachmentCount ?? 'Unknown'}`;
      const open=document.createElement('button'); open.type='button'; open.textContent='Open existing work item in Jira';
      open.addEventListener('click',()=>router.open(`/browse/${encodeURIComponent(data.issue.key)}`).catch(()=>{message.textContent='Could not open Jira work item.';}));
      result.append(summary,open); message.textContent=data.note;
    } catch { if(request===generation) message.textContent='Could not check Jira. Verify access and try again.'; }
    finally {lookup.disabled=false;}
  });
}
