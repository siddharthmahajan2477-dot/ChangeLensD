const marker = '[ChangeLens test report v1]';
const validStatuses = new Set(['pass', 'fail', 'pending', 'unknown']);
export function validateEvidence(input) {
  if (!input || !validStatuses.has(input.status)) throw new Error('Choose a test result.');
  const read = (key, max, required = false) => {
    if (typeof input[key] !== 'string') throw new Error(`Invalid ${key}.`);
    const value = input[key].trim();
    if ((required && !value) || value.length > max) throw new Error(`Invalid ${key}.`);
    return value;
  };
  return {
    status: input.status,
    test: read('test', 200, true),
    reference: read('reference', 2000),
    notes: read('notes', 2000),
    revision: input.revision === undefined ? '' : read('revision', 120),
    environment: input.environment === undefined ? '' : read('environment', 120)
  };
}
export function commentBody(report) {
  const lines = [marker, `Test: ${report.test}`, `Result (team-reported): ${report.status}`, `Evidence reference: ${report.reference || 'Not provided'}`];
  if (report.revision) lines.push(`Reported code revision: ${report.revision}`);
  if (report.environment) lines.push(`Reported environment: ${report.environment}`);
  lines.push(`Notes: ${report.notes || 'Not provided'}`);
  return { body: { type: 'doc', version: 1, content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) } };
}

export function evidenceRequestBody(input) {
  const requested = typeof input?.checks === 'string' ? input.checks : '';
  const context = typeof input?.context === 'string' ? input.context.trim() : '';
  if (requested.length > 2500 || context.length > 500) throw new Error('The evidence request is too long.');
  const checks = requested.split(/\r?\n/).map(check => check.trim()).filter(Boolean);
  if (!checks.length || checks.length > 12 || checks.some(check => check.length > 200)) {
    throw new Error('Enter 1–12 checks, with up to 200 characters per line.');
  }
  if (new Set(checks.map(check => check.toLowerCase())).size !== checks.length) throw new Error('List each check once.');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const content = [paragraph('[ChangeLens evidence request v1]')];
  if (context) content.push(paragraph(context));
  content.push({ type: 'bulletList', content: checks.map(check => ({ type: 'listItem', content: [paragraph(check)] })) });
  return { body: { type: 'doc', version: 1, content } };
}

function plain(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') return typeof node.text === 'string' ? node.text : '';
  return Array.isArray(node.content) ? node.content.map(plain).join(node.type === 'doc' ? '\n' : '') : '';
}
export function recentReports(data) {
  if (!Array.isArray(data?.comments)) throw new Error('Invalid Jira comment response.');
  return { reports: data.comments.map((comment) => ({ id: comment.id, author: comment.author?.displayName ?? 'Unknown', created: comment.created ?? null, updated: comment.updated ?? null, text: plain(comment.body) })).filter((c) => c.text.startsWith(`${marker}\n`)), scanned: data.comments.length, total: Number.isInteger(data.total) ? data.total : null };
}
