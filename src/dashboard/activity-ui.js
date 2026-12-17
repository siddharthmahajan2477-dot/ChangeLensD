export function mountActivity(container, invoke, router) {
  const heading = document.createElement('h2');
  heading.textContent = 'Jira activity calendar';
  const description = document.createElement('p');
  description.className = 'note';
  description.textContent = 'Work items created over the last 28 days, based on up to 100 items visible to you. Select a date to see its items.';
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.textContent = 'Load activity';
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  const calendar = document.createElement('div');
  calendar.className = 'activity-calendar';
  const details = document.createElement('div');
  details.setAttribute('aria-live', 'polite');
  const modeLabel = document.createElement('label');
  modeLabel.textContent = 'Calendar view';
  const mode = document.createElement('select');
  for (const [label,value] of [['Activity count','count'],['Jira work status','status']]) mode.add(new Option(label,value));
  modeLabel.append(mode);
  const legend = document.createElement('p');
  legend.className = 'note';
  container.append(heading, description, refresh, modeLabel, legend, message, calendar, details);
  let days = [];
  function paint() {
    calendar.replaceChildren();
    details.replaceChildren();
    const showsStatus = mode.value === 'status';
    legend.textContent = showsStatus
      ? 'Jira status for work created on each date. Unknown takes precedence over open, then completed. This view reflects current Jira status.'
      : 'Count of visible work created on each date. Question marks indicate partial counts.';
    for (const day of days) {
      const date = document.createElement('button');
      date.type = 'button';
      const state = day.jiraState ?? 'unknown';
      const value = showsStatus ? ({ completed:'Done', open:'Open', unknown:'Unknown', empty:'Empty' })[state] : (day.count ?? '?');
      date.textContent = day.date.slice(5) + ' · ' + value;
      date.setAttribute('aria-label', day.date + ', ' + value);
      date.setAttribute('aria-pressed', 'false');
      date.dataset.activity = showsStatus ? ({completed:'completed',open:'active',unknown:'partial',empty:'empty'})[state]
        : day.count === null ? 'partial' : day.count > 0 ? 'active' : 'empty';
      date.addEventListener('click', () => showDay(day, date));
      calendar.append(date);
    }
  }
  mode.addEventListener('change', paint);
  paint();

  function showDay(day, selected) {
    for (const button of calendar.children) button.setAttribute('aria-pressed', String(button === selected));
    const title = document.createElement('h3');
    title.textContent = day.date;
    const status = document.createElement('p');
    status.textContent = day.coverage === 'partial'
      ? `Partial coverage. ${day.observedCount} item(s) found in the returned results.`
      : `${day.count} visible work item(s) created.`;
    const list = document.createElement('ul');
    list.className = 'issue-list';
    for (const issue of day.issues) {
      const row = document.createElement('li');
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'issue-link';
      link.textContent = `${issue.key} — ${issue.summary}`;
      link.addEventListener('click', async () => {
        try { await router.open(`/browse/${encodeURIComponent(issue.key)}`); }
        catch { status.textContent = 'Could not open the Jira issue.'; }
      });
      row.append(link);
      list.append(row);
    }
    details.replaceChildren(title, status, list);
  }

  refresh.addEventListener('click', async () => {
    refresh.disabled = true;
    days = [];
    calendar.replaceChildren();
    details.replaceChildren();
    message.textContent = 'Loading Jira activity…';
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const result = await invoke('getProjectActivity', { timeZone });
      days = result.days;
      paint();
      message.textContent = result.complete ? `Showing visible work in ${timeZone}.` : `Partial results in ${timeZone}. Question marks indicate incomplete counts.`;
    } catch {
      message.textContent = 'Could not load Jira activity. Check your project access and try again.';
    } finally {
      refresh.disabled = false;
    }
  });
}
