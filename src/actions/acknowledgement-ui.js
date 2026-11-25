export function mountOwnerAcknowledgement(anchor, invoke) {
  const section = document.createElement('section');
  section.id = 'owner-acknowledgement';
  const heading = document.createElement('h3');
  heading.textContent = 'Owner acknowledgement';
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  const acknowledge = document.createElement('button');
  acknowledge.type = 'button';
  acknowledge.textContent = 'Acknowledge ownership';
  acknowledge.hidden = true;
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.textContent = 'Check acknowledgement';
  section.append(heading, refresh, message, acknowledge);
  anchor.after(section);

  refresh.addEventListener('click', async () => {
    refresh.disabled = true;
    acknowledge.hidden = true;
    message.textContent = 'Checking Jira owner…';
    try {
      const result = await invoke('getOwnerAcknowledgement');
      const date = result.at ? new Date(result.at) : null;
      message.textContent = date
        ? `The current assignee acknowledged this issue on ${date.toLocaleString()}.`
        : result.assigned ? 'The current assignee has no recorded acknowledgement.' : 'This issue is unassigned.';
      acknowledge.hidden = !result.canAcknowledge || Boolean(result.at);
    } catch {
      message.textContent = 'Could not check acknowledgement. Try again.';
    } finally {
      refresh.disabled = false;
    }
  });

  acknowledge.addEventListener('click', async () => {
    acknowledge.hidden = true;
    refresh.disabled = true;
    message.textContent = 'Saving acknowledgement…';
    try {
      const { at } = await invoke('acknowledgeOwnership');
      message.textContent = `Acknowledged on ${new Date(at).toLocaleString()}.`;
    } catch {
      message.textContent = 'Could not confirm acknowledgement. Check again to refresh the Jira owner and saved state.';
    } finally {
      refresh.disabled = false;
    }
  });
}
