export function mountDuplicateReview(anchor, invoke, router) {
  const section = document.createElement('section');
  section.id = 'duplicate-review';
  const heading = document.createElement('h3');
  heading.textContent = 'Cross-channel duplicate review';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const list = document.createElement('ul');
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.textContent = 'Check recent Jira issues';
  section.append(heading, refresh, status, list);
  anchor.after(section);

  async function check() {
    refresh.disabled = true;
    status.textContent = 'Checking for matching summaries…';
    list.replaceChildren();
    try {
      const result = await invoke('getIssueDuplicateReview');
      for (const match of result.matches) {
        const item = document.createElement('li');
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'issue-link';
        open.textContent = `${match.key} — ${match.summary} (${match.channel})`;
        open.addEventListener('click', () => router.open(`/browse/${encodeURIComponent(match.key)}`).catch(() => {
          status.textContent = 'Could not open the Jira issue.';
        }));
        item.append(open);
        list.append(item);
      }
      status.textContent = (result.flagged ? 'Flagged automatically for review. ' : '') +
        `${result.matches.length} summary or change ID match(es) across ${result.scanned} visible issues.` +
        (result.partial ? ' Search and saved index coverage are limited.' : '');
    } catch {
      status.textContent = 'Could not check Jira for duplicates. Try again.';
    } finally { refresh.disabled = false; }
  }
  refresh.addEventListener('click', check);
  void check();
}
