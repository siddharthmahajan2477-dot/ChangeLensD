/** Opt-in, per-current-user and per-current-project settings. No user IDs from UI. */
export function mountSelfReminders(container,invoke) {
  if (!container || typeof invoke!=='function') throw new TypeError('Container and invoke are required.');
  const heading=document.createElement('h2'); heading.textContent='My deadline reminders';
  const explanation=document.createElement('p'); explanation.textContent='Opt in for Jira email reminders about issues assigned to you in this project. The app uses your Jira permissions in the background. It checks up to 10 issues per scan; some issues may be missed. Jira queue acceptance does not confirm delivery. An in-flight reminder may still be sent after opting out.';
  const form=document.createElement('form');
  const enabledLabel=document.createElement('label'); const enabled=document.createElement('input'); enabled.type='checkbox'; enabledLabel.append(enabled,document.createTextNode(' Enable reminders for me'));
  const zoneLabel=document.createElement('label'); zoneLabel.textContent='Time zone'; const zone=document.createElement('input'); zone.required=true; zone.maxLength=100; zone.value=Intl.DateTimeFormat().resolvedOptions().timeZone || ''; zoneLabel.append(zone);
  const windowLabel=document.createElement('label'); windowLabel.textContent='Remind from this many days before the due date'; const windowInput=document.createElement('input'); windowInput.type='number'; windowInput.min='0'; windowInput.max='30'; windowInput.step='1'; windowInput.required=true; windowInput.value='2'; windowLabel.append(windowInput);
  const save=document.createElement('button'); save.type='submit'; save.textContent='Save my reminder settings'; save.disabled=true;
  const escalationLabel = document.createElement('label');
  escalationLabel.textContent = 'Automatically notify this project approver after 3 overdue days (optional Jira account ID)';
  const escalation = document.createElement('input');
  escalation.maxLength = 128;
  escalationLabel.append(escalation);
  const message=document.createElement('p'); message.setAttribute('role','status'); message.setAttribute('aria-live','polite');
  form.append(enabledLabel,zoneLabel,windowLabel,escalationLabel,save); container.append(heading,explanation,form,message);
  const load=async()=>{ message.textContent='Loading reminder settingsâ€¦'; try { const result=await invoke('getSelfReminderPreferences'); enabled.checked=result.enabled===true; if(result.configured){zone.value=result.timeZone;windowInput.value=String(result.windowDays); escalation.value=result.escalationRecipient || '';} message.textContent=result.enabled?'Reminders enabled for you.':'Reminders are off.'; save.disabled=false; }catch {message.textContent='Could not load settings. Check your Jira access.';} };
  form.addEventListener('submit',async(event)=>{ event.preventDefault(); if(save.disabled || !form.reportValidity())return; save.disabled=true; message.textContent='Saving settingsâ€¦'; try {const result=await invoke('setSelfReminderPreferences',{enabled:enabled.checked,timeZone:zone.value.trim(),windowDays:Number(windowInput.value),escalationRecipient:escalation.value.trim()}); message.textContent=result.enabled?'Reminders enabled for you; delivery is not guaranteed.':'Reminders disabled for you.';}catch{message.textContent='Could not confirm settings were saved. Reload before trying again.';}finally{save.disabled=false;} });
  load();
  // Keep escalation in the same opt-in as personal reminders.
}
