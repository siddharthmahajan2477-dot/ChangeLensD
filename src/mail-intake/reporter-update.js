import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const pdfKinds = {
  status: 'Current status and changes',
  report: 'Change report',
  evidence: 'Verification evidence'
};

const clean = (value, limit = 160) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, limit) : '';
const display = value => clean(value) || 'Unavailable';
export const isMailRejection = status => [400, 401, 403, 404, 413, 415, 422, 429].includes(status);
const sharedFields = { status: 'Status', priority: 'Priority', resolution: 'Resolution' };

export function reporterSections(issue, history, evidence) {
  const { fields } = issue;
  const changes = (history?.events ?? []).flatMap(event => event.changes.flatMap(change => {
    const key = String(change.field).toLowerCase();
    if (!Object.hasOwn(sharedFields, key)) return [];
    return [sharedFields[key] + ': ' + display(change.before) + ' to ' + display(change.after) +
      (clean(event.created) ? ' (' + clean(event.created, 32) + ')' : '')];
  })).slice(-6).reverse();
  const status = [
    'Issue: ' + issue.key,
    'Current status: ' + display(fields.status?.name),
    'Recent status, priority and resolution changes:',
    ...(changes.length ? changes : [history ? 'No changes to these fields in the recent history checked.' : 'Recent history unavailable.']),
    ...(history?.startAt > 0 ? ['Showing changes from the latest Jira history page.'] : [])
  ];
  const report = [
    'Issue: ' + issue.key,
    'Summary: ' + display(fields.summary),
    'Issue type: ' + display(fields.issuetype?.name),
    'Status: ' + display(fields.status?.name),
    'Priority: ' + display(fields.priority?.name),
    'Resolution: ' + display(fields.resolution?.name),
    'Last updated: ' + display(fields.updated)
  ];
  const criteria = Array.isArray(evidence?.criteria) ? evidence.criteria.slice(0, 10) : [];
  const evidenceLines = [
    'Issue: ' + issue.key,
    ...(criteria.length
      ? criteria.map(row => display(row.name) + ': ' + display(row.verdict))
      : ['No acceptance-criterion verdicts available for this issue.']),
    ...(evidence?.criteria?.length > 10 ? ['Showing the first 10 acceptance criteria.'] : [])
  ];
  return { status, report, evidence: evidenceLines };
}

export function composeReporterUpdate({ sections, text, includeStatus = true, includeReport, includeEvidence, pdf, issueKey }) {
  const body = includeStatus ? [...sections.status] : [];
  if (text.trim()) body.push('', 'Message from the Jira team:', text.trim());
  if (includeReport) body.push('', pdfKinds.report, ...sections.report);
  if (includeEvidence) body.push('', pdfKinds.evidence, ...sections.evidence);
  const attachment = pdf ? {
    name: issueKey + '-' + pdf + '.pdf',
    title: pdfKinds[pdf],
    lines: sections[pdf]
  } : null;
  return { body: body.join('\n').trim() || (attachment ? 'The selected ChangeLens PDF is attached.' : ''), attachment };
}

function pdfText(font, value) {
  return [...value].map(character => {
    try { font.encodeText(character); return character; }
    catch { return '[U+' + character.codePointAt(0).toString(16).toUpperCase() + ']'; }
  }).join('');
}

export async function reporterPdf({ title, lines }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page, y;
  function addPage() {
    page = doc.addPage([595, 842]);
    y = 780;
    page.drawText('ChangeLens | ' + title, { x: 48, y, size: 17, font: bold, color: rgb(0.1, 0.24, 0.41) });
    y -= 34;
  }
  function draw(text) {
    if (y < 60) addPage();
    page.drawText(text, { x: 48, y, size: 11, font });
    y -= 18;
  }
  addPage();
  for (const row of lines) {
    let line = '';
    for (const word of pdfText(font, row).split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (font.widthOfTextAtSize(next, 11) <= 499) { line = next; continue; }
      if (line) draw(line);
      line = '';
      for (const character of word) {
        if (font.widthOfTextAtSize(line + character, 11) > 499) { draw(line); line = ''; }
        line += character;
      }
    }
    if (line) draw(line);
    y -= 4;
  }
  return doc.save();
}
