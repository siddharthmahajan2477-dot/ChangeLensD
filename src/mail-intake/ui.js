export function mountIntakeSettings(container, invoke) {
  if (!container || typeof invoke !== 'function') throw new TypeError('A container and Forge invoke are required.');
  const title=document.createElement('h2'); title.textContent='Automatic Jira issue intake';
  const description=document.createElement('p'); description.textContent='Opt-in project setting for new Jira work items. Includes every selected type, including items not created by email. Jira email sender/origin is not verified. Jira project-admin permission is required to save.';
  const enableLabel=document.createElement('label'); const enable=document.createElement('input'); enable.type='checkbox'; enableLabel.append(enable,document.createTextNode(' Enable automatic intake for selected issue types'));
  const typeBox=document.createElement('div'); const ackLabel=document.createElement('label'); const ack=document.createElement('input'); ack.type='checkbox'; ackLabel.append(ack,document.createTextNode(' I understand this applies to all new items of these types in this project, not only email.'));
  const save=document.createElement('button'); save.type='button'; save.textContent='Save intake setting'; save.disabled=true;
  const message=document.createElement('p'); message.setAttribute('role','status'); message.setAttribute('aria-live','polite');
  container.append(title,description,enableLabel,typeBox,ackLabel,save,message);
  async function load() {
    save.disabled=true; message.textContent='Loading Jira intake settings…';
    try {
      const [setup, config] = await Promise.all([invoke('getSetup'),invoke('getIntakeConfig')]);
      if (config.status === 'invalid') throw new Error(config.message);
      if (!Array.isArray(setup.issueTypes) || !setup.issueTypes.length) throw new Error('No issue types available.');
      typeBox.replaceChildren();
      for (const type of setup.issueTypes) {
        const label=document.createElement('label'); const input=document.createElement('input'); input.type='checkbox'; input.value=type.id;
        input.checked=config.config?.issueTypeIds?.includes(type.id) ?? false; label.append(input,document.createTextNode(` ${type.name}`)); typeBox.append(label);
      }
      enable.checked=config.config?.enabled ?? false; ack.checked=false;
      message.textContent=config.status==='configured' ? 'Current project setting loaded.' : 'No project intake setting; automation is off.';
      save.disabled=false;
    } catch (error) { message.textContent=`Could not load settings: ${error.message || 'check Jira access.'}`; }
  }
  save.addEventListener('click',async()=>{
    if (!ack.checked) {message.textContent='Confirm that this setting covers all new items of selected types, not just email.';return;}
    const ids=[...typeBox.querySelectorAll('input:checked')].map((input)=>input.value);
    if (!ids.length) {message.textContent='Select at least one issue type.';return;}
    save.disabled=true; message.textContent='Saving intake setting…';
    try { const result=await invoke('saveIntakeConfig',{enabled:enable.checked,scope:'all-created-in-project',issueTypeIds:ids});message.textContent=result.status==='saved' ? 'Saved. Confirm your Jira mail handler separately; source email is never assumed.' : result.message; }
    catch {message.textContent='Could not confirm save. Reload and check before retrying.';}
    finally {save.disabled=false;}
  });
  load();
}
export function mountIntakeReceipt(container,invoke) {
  if (!container || typeof invoke !== 'function') throw new TypeError('A container and Forge invoke are required.');
  const heading=document.createElement('h2'); heading.textContent='Automatic intake record';
  const desc=document.createElement('p'); desc.textContent='This shows an issue-level record if project intake was enabled at creation. Jira issue creation does not prove the report came from email; receipt properties can be changed by authorized users or apps.';
  const button=document.createElement('button'); button.type='button'; button.textContent='Check intake record';
  const message=document.createElement('p'); message.setAttribute('role','status'); message.setAttribute('aria-live','polite');
  container.append(heading,desc,button,message);
  button.addEventListener('click',async()=>{
    button.disabled=true; message.textContent='Checking Jira intake record…';
    try {
      const result=await invoke('getIntakeReceipt');
      if(result.status==='recorded') message.textContent=`Record found. Status: ${result.receipt?.state || 'unknown'}; source: ${result.receipt?.origin || 'unknown'}. Open Jira for actual issue context.`;
      else if (result.status==='invalid') message.textContent='The intake record is invalid or unavailable; review the issue in Jira.';
      else message.textContent='No record found. This does not prove the item was not received or created by email.';
    } catch {message.textContent='Could not check intake record. Check Jira access.';}
    finally {button.disabled=false;}
  });
}
