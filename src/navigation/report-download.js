import { readableTimes } from './display-values.js';
import {Document, Packer, Paragraph} from 'docx';
import {PDFDocument} from 'pdf-lib';
import { reportPrivateField } from './report-presentation.js';

export function reportLines(title, snapshot) {
  const lines = [title];
  function visit(label, value) {
    if (value && typeof value === 'object') {
      lines.push(label);
      for (const [key, child] of Object.entries(value)) {
        if (reportPrivateField(key)) continue;
        visit(Array.isArray(value) ? 'Item ' + (Number(key) + 1) : key, child);
      }
    } else {
      lines.push(label + ': ' + (value == null ? 'Unavailable' : readableTimes(value,true)));
    }
  }
  for (const [key, value] of Object.entries(snapshot)) if (!reportPrivateField(key)) visit(key, value);
  return lines;
}

export function wordReport(lines) {
  return Packer.toBlob(new Document({sections: [{children: lines.map(text => new Paragraph(text))}]}));
}

// Browser text rendering preserves Jira names and summaries in the user's script.
export async function pdfReport(lines, onPage, { logoUrl, review = [], notice = [], footer, drawPage } = {}) {
  const pdf = await PDFDocument.create();
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1528;
  const ctx = canvas.getContext('2d');
  let logo;
  if (logoUrl) {
    logo = new Image();
    logo.src = logoUrl;
    await logo.decode();
  }

  const pages = [[]];
  let y = 72;
  function newPage() {
    pages.push([]);
    y = 72;
  }
  function append(text, heading = false) {
    const font = heading ? 'bold 30px sans-serif' : '22px sans-serif';
    ctx.font = font;
    const x = heading && logo && pages.length === 1 ? 142 : 55;
    const width = canvas.width - x - 55;
    const step = heading ? 42 : 34;
    let line = '';
    function addLine() {
      if (y > (footer ? 1430 : 1460)) newPage();
      pages.at(-1).push({text: line, font, x, y});
      y += step;
      line = '';
    }
    for (const word of text.split(/(\s+)/u)) {
      if (line && ctx.measureText(line + word).width > width) addLine();
      for (const character of word) {
        if (character === '\n' || ctx.measureText(line + character).width > width) addLine();
        if (character !== '\n') line += character;
      }
    }
    addLine();
  }
  if (logo && lines.length) {
    y = 98;
    append(lines[0], true);
    y = Math.max(y, 148);
    for (const line of lines.slice(1)) append(line);
  } else {
    for (const line of lines) append(line);
  }
  if (review.length) {
    newPage();
    append(review[0], true);
    for (const line of review.slice(1)) append(line);
  }
  if (notice.length) {
    newPage();
    append(notice[0], true);
    for (const line of notice.slice(1)) append(line);
  }
  for (const [index, entries] of pages.entries()) {
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (index === 0 && logo) {
      const ratio = Math.min(64 / logo.naturalWidth, 64 / logo.naturalHeight);
      ctx.drawImage(logo, 55, 54, logo.naturalWidth * ratio, logo.naturalHeight * ratio);
    }
    ctx.fillStyle = '#172b4d';
    for (const entry of entries) {
      ctx.font = entry.font;
      ctx.fillText(entry.text, entry.x, entry.y);
    }
    const pageText = entries.map(entry => entry.text);
    if (footer) {
      const pageLabel = 'ChangeLens · Page ' + (index + 1) + ' of ' + pages.length;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#44546f';
      ctx.font = '18px sans-serif';
      ctx.fillText(footer, 1025, 1480);
      ctx.fillText(pageLabel, 1025, 1505);
      ctx.textAlign = 'left';
      pageText.push(footer, pageLabel);
    }
    drawPage?.(canvas, index);
    onPage?.(canvas, pageText);
    const image = await pdf.embedPng(canvas.toDataURL('image/png'));
    pdf.addPage([595,842]).drawImage(image,{x:0,y:0,width:595,height:842});
  }
  return new Blob([await pdf.save()], {type:'application/pdf'});
}

export function reportButtons(parent, title, getSnapshot, pdfOptions) {
  let preview, toggle, previewVersion = 0, cached;
  const settings = snapshot => typeof pdfOptions === 'function' ? pdfOptions(snapshot) : pdfOptions;
  if (pdfOptions) {
    preview = document.createElement('div');
    preview.className = 'cl-project-pdf-preview cl-change-summary-preview';
    preview.hidden = true;
    preview.tabIndex = 0;
    preview.setAttribute('role', 'region');
    preview.setAttribute('aria-label', title + ' PDF preview');
    toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = 'View PDF';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.onclick = async () => {
      if (!preview.hidden) { reset(); return; }
      const snapshot = getSnapshot();
      if (!snapshot) { status.textContent = 'Load the report first.'; return; }
      const ticket = ++previewVersion;
      toggle.disabled = true;
      status.textContent = 'Preparing PDF preview…';
      try {
        const pages = [];
        const options = settings(snapshot);
        const blob = await pdfReport(options.lines ?? reportLines(title,snapshot), (canvas, text) => {
          const page = document.createElement('canvas');
          page.width = canvas.width;
          page.height = canvas.height;
          page.getContext('2d').drawImage(canvas, 0, 0);
          page.setAttribute('role', 'img');
          page.setAttribute('aria-label', text.join('\n'));
          pages.push(page);
        }, options);
        if (previewVersion !== ticket || getSnapshot() !== snapshot) return;
        cached = { snapshot, blob };
        preview.replaceChildren(...pages);
        preview.hidden = false;
        toggle.textContent = 'Hide PDF';
        toggle.setAttribute('aria-expanded', 'true');
        status.textContent = '';
      } catch {
        if (previewVersion === ticket) status.textContent = 'Could not prepare the PDF preview. Try again.';
      } finally {
        if (previewVersion === ticket) toggle.disabled = false;
      }
    };
    parent.append(toggle);
  }
  function reset() {
    previewVersion++;
    cached = undefined;
    if (!preview) return;
    preview.replaceChildren();
    preview.hidden = true;
    toggle.disabled = false;
    toggle.textContent = 'View PDF';
    toggle.setAttribute('aria-expanded', 'false');
    status.textContent = '';
  }
  const status = document.createElement('span');
  status.setAttribute('role','status');
  for (const [extension, label, render] of [['pdf','Download PDF',pdfReport],['docx','Download Word (.docx)',wordReport]]) {
    if (extension === 'docx' && pdfOptions?.pdfOnly) continue;
    if (extension === 'docx' && typeof pdfOptions === 'function') continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = async () => {
      const snapshot = getSnapshot();
      if (!snapshot) { status.textContent = 'Load the report first.'; return; }
      button.disabled = true;
      try {
        const options = settings(snapshot);
        const blob = extension === 'pdf' && cached?.snapshot === snapshot
          ? cached.blob
          : await render(options?.lines ?? reportLines(title,snapshot), undefined, options);
        if (pdfOptions && getSnapshot() !== snapshot) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = title.toLowerCase().replace(/[^a-z0-9]+/g,'-') + '.' + extension;
        parent.append(a);
        a.click();
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
        status.textContent = 'Download requested.';
      } catch { status.textContent = 'Could not prepare the report. Retry the download.'; }
      finally { button.disabled = false; }
    };
    parent.append(button);
  }
  parent.append(status);
  if (preview) parent.append(preview);
  return reset;
}
