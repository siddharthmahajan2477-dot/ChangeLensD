function node(tag, value) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  return element;
}

function field(form, text, options) {
  const input = Object.assign(node('input'), { required: true, autocomplete: 'off', ...options });
  const label = node('label', text);
  label.append(input);
  form.append(label);
  return input;
}

export function mountGitHubAppSetup(container, status, invoke) {
  const form = node('form');
  const appId = field(form, 'GitHub App ID', { inputMode: 'numeric', pattern: '[1-9][0-9]{0,15}', maxLength: 16 });
  const installationId = field(form, 'GitHub installation ID', { inputMode: 'numeric', pattern: '[1-9][0-9]{0,15}', maxLength: 16 });
  const privateKey = field(form, 'GitHub App private key (PEM)', {
    type: 'password', autocomplete: 'new-password', maxLength: 8192
  });
  const verify = node('button', 'Verify and save GitHub connection');
  verify.type = 'submit';
  form.append(verify);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const pem = privateKey.value.trim().match(/^-----BEGIN ((?:RSA )?PRIVATE KEY)-----\s*([A-Za-z0-9+/=\s]+?)\s*-----END \1-----$/);
    if (!pem) {
      status.textContent = 'Paste the full PEM key, including its BEGIN and END lines.';
      privateKey.focus();
      return;
    }
    const encoded = pem[2].replace(/\s/g, '').match(/.{1,64}/g);
    if (!encoded) {
      status.textContent = 'Paste the full PEM key from GitHub.';
      return;
    }
    const payload = {
      appId: appId.value,
      installationId: installationId.value,
      privateKey: ['-----BEGIN ' + pem[1] + '-----', ...encoded, '-----END ' + pem[1] + '-----'].join('\n')
    };
    privateKey.value = '';
    verify.disabled = true;
    status.textContent = 'Verifying the repository, branch and workflow with GitHub…';
    try {
      const result = await invoke('saveGitHubAppConnection', payload);
      status.textContent = result.message;
    } catch {
      status.textContent = 'Could not save the connection. Confirm you have Jira project administrator access and retry.';
    } finally {
      verify.disabled = false;
    }
  });

  const steps = node('ol');
  steps.append(
    node('li', 'In GitHub, create a dedicated app with read-only Actions, Contents and Pull requests permissions.'),
    node('li', 'Install it on the repository in your Jira release policy. Copy the App ID from app settings and the installation ID from the installation settings URL.'),
    node('li', 'Generate the app’s private key. Paste the full PEM below. Only Jira project admins can save the connection.')
  );
  container.append(steps, form);
}
