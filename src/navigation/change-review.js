/** Render an actor's pending edits, with separate authorization and receipts per issue. */
export function mountChangeReview({body, invoke, back, current, node, button}) {
  const selected = new Map();
  const outcomes = new Map();
  const cursors = [null];
  const page = node('section');
  const message = node('p');
  message.setAttribute('role','status');
  const controls = node('div');
  controls.className = 'cl-review-controls';
  const selection = node('div');
  const send = button('Send selected updates', sendSelection);
  const refresh = button('Refresh changes', () => load({allowRetry:true}));
  const previous = button('Previous', () => { cursors.pop(); void load(); });
  const next = button('Next', () => { cursors.push(nextCursor); void load(); });
  const step = node('span');
  controls.append(previous,step,next,refresh);
  body.replaceChildren(button('Back',back),node('h2','Review changes'),message,page,controls,selection,send);
  let nextCursor = null, loading = false, sending = false;
  let visible = [], projectEdits=[];

  function selectable(issue) {
    return issue.hasRecipient && issue.rows?.length && !issue.unavailable && !issue.limited && !outcomes.has(issue.issueKey);
  }
  function updateControls() {
    previous.disabled = loading || sending || cursors.length === 1;
    next.disabled = loading || sending || !nextCursor;
    refresh.disabled = loading || sending;
    send.disabled = loading || sending || !selected.size;
    step.textContent = 'Page '+cursors.length;
    selection.replaceChildren();
    if(selected.size) {
      selection.append(node('strong','Selected updates'));
      for (const issue of selected.values()) selection.append(node('p',issue.issueKey+' → '+issue.recipient));
    }
    for (const [key,outcome] of outcomes) selection.append(node('p',key+' · '+outcome.message));
  }
  function renderIssues() {
    page.replaceChildren();
    if(projectEdits.length){
      const activity=node('article');
      activity.append(node('h3','Your project activity'));
      for(const edit of projectEdits) activity.append(node('p',edit.label+' · '+edit.at));
      page.append(activity);
    }
    for (const issue of visible) {
      const card = node('article');
      card.append(node('h3',[issue.issueKey,issue.summary].filter(Boolean).join(' · ')));
      if (issue.unavailable) card.append(node('p','Change history unavailable.'));
      else {
        if (issue.limited) card.append(node('p','Only part of the change history is available.'));
        if (!issue.rows.length && !issue.limited) card.append(node('p','No pending changes.'));
        for (const row of issue.rows) {
          const line=node('p');
          line.append(node('strong',row.field),' · '+row.from+' → '+row.to);
          card.append(line);
        }
        if (issue.rows.length) {
          card.append(node('p','Recipient · '+issue.recipient));
          const label=node('label');
          const check=node('input');
          check.type='checkbox';
          check.checked=selected.has(issue.issueKey);
          check.disabled=sending || !selectable(issue);
          check.onchange=()=>{
            if(check.checked && selectable(issue)) selected.set(issue.issueKey,issue);
            else selected.delete(issue.issueKey);
            updateControls();
          };
          label.append(check,' Include '+issue.issueKey+' in update');
          card.append(label);
        }
      }
      page.append(card);
    }
  }
  async function load({allowRetry = false} = {}) {
    if (!current() || loading || sending) return;
    loading=true;
    page.replaceChildren();
    message.textContent='Loading pending changes…';
    updateControls();
    try {
      const result=await invoke('reviewProjectUpdates',{cursor:cursors.at(-1)});
      if (!current()) return;
      visible=result.issues;
      projectEdits=result.projectEdits || [];
      nextCursor=result.next;
      for(const issue of visible) {
        const prior=selected.get(issue.issueKey);
        if(prior && (prior.token!==issue.token || !selectable(issue))) selected.delete(issue.issueKey);
        const outcome=outcomes.get(issue.issueKey);
        if (outcome && !issue.unavailable && (outcome.token !== issue.token || (allowRetry && outcome.retryable))) {
          outcomes.delete(issue.issueKey);
        }
      }
      renderIssues();
      message.textContent=visible.length ? 'Choose the issues to include. Each update goes to the assignee shown.' : 'No pending updates on this page.';
    } catch {
      if(!current()) return;
      nextCursor=null;
      message.textContent='Could not load this page. Refresh changes to retry.';
    } finally {
      loading=false;
      if(current()) updateControls();
    }
  }
  async function sendSelection() {
    if (loading || sending || !selected.size) return;
    sending=true;
    renderIssues();
    updateControls();
    for (const issue of [...selected.values()]) {
      if (!current()) break;
      message.textContent='Requesting update for '+issue.issueKey+'…';
      let result;
      try { result=await invoke('notifyProjectIssueUpdate',{issueKey:issue.issueKey,token:issue.token}); }
      catch { result={message:'Request unconfirmed. Check Jira before retrying.'}; }
      outcomes.set(issue.issueKey,{token:issue.token,message:result.message,retryable:result.retryable === true});
      selected.delete(issue.issueKey);
      if(current()) updateControls();
    }
    sending=false;
    if(current()) {
      renderIssues();
      updateControls();
      message.textContent='Review the request result for each issue.';
    }
  }
  return load();
}
