function node(tag, text) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  return item;
}

function field(label, control) {
  const item = node('label', label);
  item.append(control);
  return item;
}

const feedback = {
  'setup-required': 'Outbound email needs administrator setup.',
  'no-thread': 'This issue has no verified reporter email thread.',
  empty: 'Select email content, add a message, or choose a PDF attachment.',
  'provider-rejected': 'Postmark rejected the email. Check the provider setup, then preview and retry.',
  'preview-stale': 'The Jira content changed. Generate a new preview before sending.'
};

export function mountReporterEmail(container, invoke) {
  const form = node('form');
  form.className = 'cl-reporter-email';
  const fields = node('fieldset');
  fields.append(node('legend', 'Email content'));
  const status = node('input');
  status.type = 'checkbox';
  status.checked = true;
  const report = node('input');
  report.type = 'checkbox';
  const evidence = node('input');
  evidence.type = 'checkbox';
  const note = node('textarea');
  note.maxLength = 3000;
  note.rows = 4;
  const pdf = node('select');
  pdf.append(
    new Option('No PDF attachment', ''),
    new Option('Current status and changes PDF', 'status'),
    new Option('Change report PDF', 'report'),
    new Option('Verification evidence PDF', 'evidence')
  );
  fields.append(field('Current status and recent changes', status), field('Include change report', report),
    field('Include verification evidence', evidence), field('Additional message (optional)', note),
    field('PDF attachment', pdf));
  const preview = node('button', 'Preview email');
  preview.type = 'button';
  const send = node('button', 'Send to verified reporter');
  send.type = 'submit';
  send.disabled = true;
  const output = node('div');
  const message = node('p');
  message.setAttribute('role', 'status');
  form.append(fields, preview, send, message, output);
  container.append(form);

  let draft = null;
  const payload = () => ({ text: note.value, includeStatus: status.checked, includeReport: report.checked, includeEvidence: evidence.checked, pdf: pdf.value });
  function invalidate() {
    draft = null;
    send.disabled = true;
    output.replaceChildren();
  }
  form.addEventListener('input', () => {
    if (draft) {
      invalidate();
      message.textContent = 'Email options changed. Preview again before sending.';
    }
  });

  preview.addEventListener('click', async () => {
    invalidate();
    fields.disabled = preview.disabled = true;
    message.textContent = 'Reading the current Jira issue…';
    try {
      const data = payload();
      const result = await invoke('previewReporterUpdate', data);
      if (result.status !== 'ready') {
        message.textContent = feedback[result.status] ?? 'Email preview unavailable.';
        return;
      }
      draft = { ...data, digest: result.digest };
      output.append(node('h4', 'Email body'), node('pre', result.body));
      if (result.attachment) {
        const details = node('details');
        details.append(node('summary', 'PDF preview · ' + result.attachment.name),
          node('pre', result.attachment.lines.join('\n')));
        output.append(details);
      }
      message.textContent = 'Review the content before sending it to the verified reporter.';
      send.disabled = false;
    } catch {
      message.textContent = 'Could not preview this email. Check Jira issue access and try again.';
    } finally {
      fields.disabled = preview.disabled = false;
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!draft || send.disabled) return;
    fields.disabled = preview.disabled = send.disabled = true;
    message.textContent = 'Checking the preview and sending the email…';
    try {
      const result = await invoke('publishReporterUpdate', draft);
      if (result.accepted) {
        invalidate();
        note.value = '';
        message.textContent = 'Postmark accepted the email.';
      } else {
        invalidate();
        message.textContent = feedback[result.status] ?? 'Postmark acceptance was not confirmed.';
      }
    } catch {
      invalidate();
      message.textContent = 'Send could not be confirmed. Check Postmark activity before retrying.';
    } finally {
      fields.disabled = preview.disabled = false;
    }
  });
}
