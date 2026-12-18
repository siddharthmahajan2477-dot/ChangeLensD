import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { composeReporterUpdate, isMailRejection, reporterPdf, reporterSections } from '../src/mail-intake/reporter-update.js';

const issue = { key: 'CLTEST-7', fields: { status: { name: 'In Progress' }, summary: 'Detailed change report' } };
const history = { startAt: 0, events: [{ created: '2026-12-18T09:00:00Z', changes: [
  { field: 'status', before: 'Open', after: 'In Progress' },
  { field: 'description', before: 'private old text', after: 'private new text' }
] }] };
const evidence = { criteria: [{ name: 'Checkout records one charge', verdict: 'Verified' }] };
const sections = reporterSections(issue, history, evidence);

test('the default update includes the current issue status and selected change history only', () => {
  const result = composeReporterUpdate({ sections, text: '', issueKey: issue.key });
  assert.match(result.body, /Current status: In Progress/);
  assert.match(result.body, /Status: Open to In Progress/);
  assert.doesNotMatch(result.body, /private|Detailed change report|Checkout records/);
  assert.equal(result.attachment, null);
});

test('PDF and body selections are independent and produce an actual PDF', async () => {
  const result = composeReporterUpdate({ sections, text: 'A message for the reporter.', includeStatus: false,
    includeReport: true, pdf: 'evidence', issueKey: issue.key });
  assert.match(result.body, /A message for the reporter/);
  assert.match(result.body, /Detailed change report/);
  assert.doesNotMatch(result.body, /Checkout records|Recent status/);
  assert.equal(result.attachment.name, 'CLTEST-7-evidence.pdf');
  assert.match(result.attachment.lines.join(' '), /Checkout records one charge: Verified/);
  const bytes = await reporterPdf(result.attachment);
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
});

test('only explicit provider rejections allow a retry', () => {
  for (const status of [401, 413, 422, 429]) assert.equal(isMailRejection(status), true);
  for (const status of [200, 408, 500, 503]) assert.equal(isMailRejection(status), false);
});
