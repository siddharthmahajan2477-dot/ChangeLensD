import { setDisplayText } from '../navigation/display-values.js';
/** Mount in the existing issue panel; dependencies are Forge bridge invoke/router. */
export function mountGraphPullRequests({ container, invoke, router }) {
  if (!container || typeof invoke !== 'function' || typeof router?.open !== 'function') throw new TypeError('UI container and Forge bridge are required.');
  const heading = document.createElement('h2'); heading.textContent = 'Teamwork Graph: linked pull requests';
  const description = document.createElement('p'); description.textContent = 'Shows up to 25 graph-indexed pull requests available to your account. Results can be incomplete or delayed; this is not a complete dependency scan or evidence verification.';
  const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Load linked pull requests';
  const message = document.createElement('p'); message.setAttribute('role', 'status'); message.setAttribute('aria-live', 'polite');
  const list = document.createElement('ul');
  container.append(heading, description, button, message, list);
  button.addEventListener('click', async () => {
    button.disabled = true; message.textContent = 'Loading Teamwork Graph…'; list.replaceChildren();
    try {
      const result = await invoke('getGraphPullRequests');
      if (result.status !== 'ok') { message.textContent = result.message || 'Teamwork Graph is unavailable.'; return; }
      for (const pr of result.requests) {
        const item = document.createElement('li');
        const title = pr.name || 'Unnamed pull request';
        if (pr.url) {
          const open = document.createElement('button'); open.type = 'button'; open.textContent = title;
          open.addEventListener('click', () => router.open(pr.url).catch(() => { message.textContent = 'Link was not opened.'; }));
          item.append(open);
        } else { const span = document.createElement('span'); span.textContent = title; item.append(span); }
        const metadata = document.createElement('p'); setDisplayText(metadata, `Status: ${pr.status || 'Unknown'} · Updated: ${pr.updatedAt || 'Unknown'}`); item.append(metadata); list.append(item);
      }
      const limitations = [];
      if (result.hasMore) limitations.push('More results exist; only the first 25 are shown.');
      if (result.omitted) limitations.push(`${result.omitted} item(s) could not be interpreted.`);
      message.textContent = `${result.requests.length} visible result(s). ${limitations.join(' ')} ${result.note}`;
    } catch { message.textContent = 'Could not load Teamwork Graph. Check site access, permissions and configuration.'; }
    finally { button.disabled = false; }
  });
}
