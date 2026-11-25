import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenNote } from '../src/actions/note-access.js';
import { consumerCandidates, summarizeProjectWork } from '../src/dashboard/project-report.js';
import { attachmentMultipart } from '../src/mail-intake/postmark.js';

test('notes deny non-recipients, revocation and the precise expiry boundary', () => {
  const note = { recipient: 'recipient', expires: '2026-11-23T12:00:00Z' };
  const expires = Date.parse(note.expires);
  assert.equal(canOpenNote(note, 'recipient', { now: expires - 1, revoked: false }), true);
  assert.equal(canOpenNote(note, 'author', { now: expires - 1, revoked: false }), false);
  assert.equal(canOpenNote(note, 'recipient', { now: expires - 1, revoked: true }), false);
  assert.equal(canOpenNote(note, 'recipient', { now: expires, revoked: false }), false);
});

test('report keeps unknown and complete work out of overdue totals', () => {
  const make = (key, category) => ({ key, fields: { duedate: '2026-11-21', status: { statusCategory: { key: category } } } });
  const result = summarizeProjectWork({ issues: [make('CL-1', 'new'), make('CL-2', 'done'), make('CL-3', 'unsupported')], nextPageToken: 'next' }, '2026-11-23');
  assert.equal(result.counts.overdue, 1);
  assert.equal(result.counts.completed, 1);
  assert.equal(result.counts.unknownStatus, 1);
  assert.equal(result.complete, false);
});

test('linked candidates deduplicate by issue and retain the direction labels', () => {
  const issue = { key: 'CL-2' };
  assert.deepEqual(consumerCandidates({ key: 'CL-1', fields: { issuelinks: [
    { outwardIssue: issue, type: { outward: 'blocks' } },
    { inwardIssue: issue, type: { inward: 'is needed by' } }
  ] } }), [{ key: 'CL-2', labels: ['blocks', 'is needed by'] }]);
});

test('attachment encoder accepts bounded bytes and rejects invalid types, names and contents', () => {
  const content = Buffer.from('hello').toString('base64');
  const result = attachmentMultipart([
    { name: 'check.txt', content }, { name: 'unsafe.exe', content },
    { name: 'image.png', content }, { name: 'inject\r\n.txt', content }
  ]);
  assert.equal(result.count, 1);
  assert.match(result.body.toString(), /name="file"; filename="check.txt"\r\n/);
  assert.match(result.body.toString(), /\r\nhello\r\n/);
});
