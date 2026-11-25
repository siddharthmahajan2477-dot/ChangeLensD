/** Display storage markup and manage reviewed append proposals. */
import { inlineConfirmation } from '../navigation/confirmation.js';

export function mountConfluenceReader(container, invoke) {
  if (!container || typeof invoke !== 'function') throw new TypeError('Container and invoke function are required.');
  const heading = document.createElement('h2'); heading.textContent = 'Confluence page';
  const info = document.createElement('p'); info.textContent = 'Enter a page ID to read it or propose an update using your Confluence access.';
  const label = document.createElement('label'); label.textContent = 'Confluence page ID';
  const input = document.createElement('input'); input.type = 'text'; input.inputMode = 'numeric'; input.maxLength = 20; input.autocomplete = 'off'; label.append(input);
  const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Read page';
  const message = document.createElement('p'); message.setAttribute('role', 'status'); message.setAttribute('aria-live', 'polite');
  const output = document.createElement('section');
  container.append(heading, info, label, button, message, output);
  const openProposal = mountProposalReview(container, invoke);
  let generation = 0;
  input.addEventListener('input', () => { generation++; output.replaceChildren(); message.textContent = ''; });
  button.addEventListener('click', async () => {
    const pageId = input.value.trim(); const request = ++generation; output.replaceChildren();
    if (!/^\d{1,20}$/.test(pageId)) { message.textContent = 'Enter a numeric page ID.'; return; }
    button.disabled = true; message.textContent = 'Reading Confluence page…';
    try {
      const result = await invoke('getConfluencePage', { pageId });
      if (generation !== request) return;
      if (result.status !== 'available') { message.textContent = result.message || 'Page unavailable.'; return; }
      const title = document.createElement('h3'); title.textContent = result.page.title;
      const version = document.createElement('p'); version.textContent = `Page ${result.page.id} · Version: ${result.page.version ?? 'unknown'}`;
      const content = document.createElement('pre'); content.className = 'confluence-storage-text';
      content.textContent = result.page.content ?? 'Page content unavailable.';
      output.append(title, version, content);
      message.textContent = result.page.truncated ? 'Content is truncated; open Confluence for the full page.' : 'Page loaded. Content is displayed as storage markup.';
      if (result.page.status === 'current' && !result.page.truncated &&
          Number.isSafeInteger(result.page.version) && typeof result.page.content === 'string') {
        mountAppendForm(output, result.page, invoke, openProposal, (busy) => {
          input.disabled = busy;
          button.disabled = busy;
        });
      }
    } catch { if (generation === request) message.textContent = 'Could not read the page. Check Confluence connection, consent and permissions.'; }
    finally { button.disabled = false; }
  });
}

function mountAppendForm(container, page, invoke, openProposal, setBusy) {
  const heading = document.createElement('h3');
  heading.textContent = 'Propose a change update';
  const label = document.createElement('label');
  label.textContent = 'Update text';
  const text = document.createElement('textarea');
  text.maxLength = 4000;
  label.append(text);
  const reviewerLabel = document.createElement('label');
  reviewerLabel.textContent = 'Reviewer Jira account ID';
  const reviewer = document.createElement('input');
  reviewer.maxLength = 128;
  reviewerLabel.append(reviewer);
  const previewButton = document.createElement('button');
  previewButton.type = 'button';
  previewButton.textContent = 'Preview update';
  const preview = document.createElement('pre');
  preview.className = 'confluence-storage-text';
  preview.hidden = true;
  const save = document.createElement('button');
  save.type = 'button';
  save.textContent = 'Save proposal';
  save.disabled = true;
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  container.append(heading, label, reviewerLabel, previewButton, preview, save, status);
  let reviewedText = null;

  text.addEventListener('input', () => {
    reviewedText = null;
    preview.hidden = true;
    save.disabled = true;
    status.textContent = '';
  });
  previewButton.addEventListener('click', () => {
    const value = text.value.trim();
    if (!value) {
      status.textContent = 'Enter the update text first.';
      return;
    }
    reviewedText = value;
    preview.textContent = value.split(/\r\n|\r|\n/).map(line => '+' + line).join('\n');
    preview.hidden = false;
    save.disabled = false;
    status.textContent = `Proposed addition to “${page.title}” (version ${page.version}).`;
  });
  save.addEventListener('click', async () => {
    if (reviewedText === null || save.disabled) return;
    save.disabled = true;
    text.disabled = true;
    previewButton.disabled = true;
    setBusy(true);
    status.textContent = 'Saving proposal…';
    try {
      const result = await invoke('saveConfluenceProposal', {
        pageId: page.id, version: page.version, text: reviewedText, reviewer: reviewer.value.trim()
      });
      status.textContent = 'Proposal saved. Share its ID with the assigned reviewer.';
      openProposal(result.code);
    } catch (error) {
      status.textContent = error.message || 'Could not confirm the proposal was saved.';
      save.disabled = false;
      text.disabled = false;
      previewButton.disabled = false;
    } finally {
      setBusy(false);
    }
  });
}

function mountProposalReview(container, invoke) {
  const label = document.createElement('label');
  label.textContent = 'Saved proposal ID';
  const code = document.createElement('input');
  code.maxLength = 36;
  code.autocomplete = 'off';
  label.append(code);
  const load = document.createElement('button');
  load.type = 'button'; load.textContent = 'Load proposal';
  const approve = document.createElement('button');
  approve.type = 'button'; approve.textContent = 'Approve this diff'; approve.hidden = true;
  const publish = document.createElement('button');
  publish.type = 'button'; publish.textContent = 'Publish approved update'; publish.hidden = true;
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  const diff = document.createElement('pre');
  diff.className = 'confluence-storage-text';
  container.append(label, load, message, diff, approve, publish);
  const confirmPublish = inlineConfirmation(publish);
  let currentCode = null;
  let proposal;
  function clear() {
    currentCode = null;
    proposal = null;
    confirmPublish.reset();
    diff.textContent = '';
    approve.hidden = publish.hidden = true;
  }
  async function show(id) {
    clear();
    const value = await invoke('getConfluenceProposal', { code: id });
    currentCode = id;
    proposal = value;
    diff.textContent = value.diff;
    message.textContent = `${value.title} · base version ${value.version} · ${value.state}` +
      (value.current || value.state === 'published' ? '' : ' · page changed');
    approve.hidden = !value.canApprove;
    publish.hidden = !value.canPublish;
    if (value.canPublish) message.textContent += '. Publish after collaborators have saved any open drafts in Confluence.';
  }
  async function execute(action) {
    if (load.disabled) return;
    code.disabled = load.disabled = approve.disabled = publish.disabled = true;
    try { await action(); }
    catch (error) { clear(); message.textContent = error.message || 'Could not confirm the result. Check the proposal again.'; }
    finally { code.disabled = load.disabled = approve.disabled = publish.disabled = false; }
  }
  code.addEventListener('input', () => { clear(); message.textContent = ''; });
  load.addEventListener('click', () => execute(() => show(code.value.trim())));
  approve.addEventListener('click', () => execute(async () => {
    if (!currentCode) return;
    const id = currentCode;
    await invoke('approveConfluenceProposal', { code: id });
    await show(id);
  }));
  publish.addEventListener('click', () => execute(async () => {
    if (!currentCode || !proposal) return;
    if (!confirmPublish.confirm(currentCode, () => {
      message.textContent = `Publish the approved update to ${proposal.title}, based on version ${proposal.version}? Select Confirm to continue.`;
    })) return;
    const result = await invoke('publishConfluenceProposal', { code: currentCode, confirmed: true });
    clear();
    message.textContent = result.status === 'published' ? `Published as version ${result.version}.` : result.message;
  }));
  return id => {
    code.value = id;
    void execute(() => show(id));
  };
}

