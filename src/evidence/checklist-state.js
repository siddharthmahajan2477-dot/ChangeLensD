import { validateChecklist, assessmentComment } from './readiness.js';
const marker = '[ChangeLens checklist state v2]';
const persistedCheck = ({ name, status, reference, revision, environment }) => ({
  name, status, reference, ...(revision ? { revision } : {}), ...(environment ? { environment } : {})
});
export function stateComment(assessment, baseCommentId) {
  const body = assessmentComment(assessment);
  const target = assessment.target;
  const record = { version: 2, parentCommentId: baseCommentId, checks: assessment.checks.map(persistedCheck),
    ...(target?.revision || target?.environment ? { target } : {}) };
  body.body.content.push({ type: 'paragraph', content: [{ type: 'text', text: marker }] });
  body.body.content.push({ type: 'paragraph', content: [{ type: 'text', text: JSON.stringify(record) }] });
  return body;
}
function paragraphs(body) {
  if (body?.type !== 'doc' || !Array.isArray(body.content)) return [];
  return body.content.map((node) => Array.isArray(node.content) ? node.content.map((child) => child.type === 'text' ? child.text ?? '' : '').join('') : '');
}
export function latestChecklist(data) {
  if (!Array.isArray(data?.comments)) throw new Error('Jira returned an invalid comment list.');
  if (!Number.isInteger(data.total) || data.total > data.comments.length) return { status: 'incomplete' };
  const snapshots = [];
  for (const comment of data.comments) {
    const lines = paragraphs(comment.body);
    const index = lines.indexOf(marker);
    if (index < 0) continue;
    try {
      if (!comment.id || lines[index + 1] == null) throw new Error('missing state');
      const record = JSON.parse(lines[index + 1]);
      if (record.version !== 2 || !(record.parentCommentId === null || typeof record.parentCommentId === 'string')) throw new Error('unsupported state');
      const validated = validateChecklist(record);
      snapshots.push({ status: 'found', commentId: String(comment.id), parentCommentId: record.parentCommentId,
        checks: validated.checks.map(persistedCheck), ...(record.target ? { target: validated.target } : {}),
        author: comment.author?.displayName ?? 'Unknown', created: comment.created ?? null,
        edited: Boolean(comment.updated && comment.created && comment.updated !== comment.created) });
    } catch { return { status: 'invalid' }; }
  }
  if (snapshots.some((snapshot) => snapshot.edited)) return { status: 'invalid' };
  const children = new Map();
  for (const snapshot of snapshots) {
    const key = snapshot.parentCommentId;
    children.set(key, (children.get(key) ?? 0) + 1);
    if (children.get(key) > 1) return { status: 'conflict' };
  }
  for (let i = 0; i < snapshots.length; i++) {
    const expectedParent = snapshots[i + 1]?.commentId ?? null;
    if (snapshots[i].parentCommentId !== expectedParent) return { status: 'conflict' };
  }
  return snapshots[0] ?? { status: 'none' };
}
