export function mountBitbucket(anchor, invoke, router) {
  const section = document.createElement('section');
  section.id = 'bitbucket-reader';
  const title = document.createElement('h2');
  title.textContent = 'Bitbucket Cloud';
  const hint = document.createElement('p');
  hint.textContent = 'Look up a pull request or the root package.json at a commit using your Bitbucket access.';
  const form = document.createElement('form');
  const fields = {};
  for (const [name, description] of [
    ['workspace', 'Workspace slug'], ['repository', 'Repository slug'], ['identifier', 'Pull request number']
  ]) {
    const label = document.createElement('label');
    const caption = document.createElement('span');
    caption.textContent = description;
    const input = document.createElement('input');
    input.name = name;
    input.maxLength = 100;
    input.required = true;
    label.append(caption, input);
    form.append(label);
    fields[name] = { caption, input };
  }
  const kindLabel = document.createElement('label');
  kindLabel.textContent = 'Look up';
  const kind = document.createElement('select');
  kind.add(new Option('Pull request', 'pull-request'));
  kind.add(new Option('Declared npm dependencies', 'dependencies'));
  kind.add(new Option('Transitive npm dependencies', 'lockfile'));
  kindLabel.append(kind);
  form.prepend(kindLabel);
  const button = document.createElement('button');
  button.type = 'submit';
  button.textContent = 'Load Bitbucket context';
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  const output = document.createElement('div');
  form.append(button);
  section.append(title, hint, form, message, output);
  anchor.after(section);

  kind.addEventListener('change', () => {
    fields.identifier.caption.textContent = kind.value === 'pull-request' ? 'Pull request number' : 'Full commit SHA';
    fields.identifier.input.value = '';
  });
  form.addEventListener('input', () => { output.replaceChildren(); message.textContent = ''; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const data = Object.fromEntries(new FormData(form));
    const submittedKind = kind.value;
    for (const control of form.elements) control.disabled = true;
    output.replaceChildren();
    message.textContent = 'Connecting to Bitbucket…';
    try {
      const result = await invoke('getBitbucketContext', {
        kind: submittedKind, workspace: data.workspace.trim(), repository: data.repository.trim(),
        number: data.identifier.trim(), commit: data.identifier.trim()
      });
      if (result.status !== 'available') { message.textContent = result.message; return; }
      if (result.kind === 'pull-request') {
        const open = document.createElement('button');
        open.type = 'button';
        open.textContent = result.title;
        open.addEventListener('click', () => router.open(result.url).catch(() => { message.textContent = 'Could not open the pull request.'; }));
        output.append(open);
        message.textContent = `${result.state} · Approvals: ${result.approvals ?? 'unknown'} · Changes requested: ${result.changesRequested ?? 'unknown'} · Source commit: ${result.commit ?? 'unknown'}`;
      } else {
        const list = document.createElement('ul');
        for (const dependency of result.dependencies) {
          const item = document.createElement('li');
          const relationship = result.kind === 'lockfile'
            ? dependency.depth === 1 ? 'direct' : `transitive via ${dependency.via}`
            : dependency.group;
          item.textContent = `${dependency.name} · ${relationship} · ${dependency.version ?? 'version omitted'}`;
          list.append(item);
        }
        output.append(list);
        message.textContent = result.kind === 'lockfile'
          ? `${result.total} reachable packages at ${result.commit}. ${result.partial ? `Partial graph, ${result.missingEdges} unresolved references or scan limit reached.` : 'Lockfile references resolved.'}`
          : `Showing ${result.dependencies.length} of ${result.total} declared dependencies in package.json at ${result.commit}.`;
      }
    } catch {
      message.textContent = 'Could not load Bitbucket. Check the account connection and repository access, then try again.';
    } finally {
      for (const control of form.elements) control.disabled = false;
    }
  });
}
