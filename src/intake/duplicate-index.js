import { createHash } from 'node:crypto';
import { kvs, WhereConditions } from '@forge/kvs';
import { canonicalSummary } from './duplicates.js';

export const changeReference = value => typeof value === 'string' && /^[a-z\d][a-z\d-]{2,63}$/i.test(value.trim()) ? value.trim().toLowerCase() : '';
const prefix = (projectId, kind, value) => {
  if (!/^\d{1,20}$/.test(String(projectId))) throw new Error('Invalid project ID.');
  return 'cl-dup-index:' + createHash('sha256').update(JSON.stringify([String(projectId), kind, value])).digest('hex') + ':';
};
function fingerprints(projectId, summary, reference) {
  return [['summary', canonicalSummary(summary)], ['reference', changeReference(reference)]]
    .filter(([, value]) => value).map(([kind, value]) => prefix(projectId, kind, value));
}
export function referenceFromLabels(labels) {
  if (!Array.isArray(labels)) return '';
  const matches = labels.filter(label => typeof label === 'string' && label.startsWith('cl-change-'))
    .map(label => changeReference(label.slice('cl-change-'.length))).filter(Boolean);
  return matches.length === 1 ? matches[0] : '';
}
export async function indexDuplicateIssue(projectId, issueId, summary, reference) {
  if (!/^\d{1,20}$/.test(String(issueId))) return;
  await Promise.all(fingerprints(projectId, summary, reference).map(key =>
    kvs.set(key + issueId, { issueId: String(issueId) })));
}
export async function indexedDuplicateIds(projectId, summary, reference) {
  const responses = await Promise.all(fingerprints(projectId, summary, reference).map(key =>
    kvs.query().where('key', WhereConditions.beginsWith(key)).limit(8).getMany()));
  return {
    ids: [...new Set(responses.flatMap(page => page.results.map(item => item.value?.issueId)))].filter(id => /^\d{1,20}$/.test(id ?? '')),
    partial: responses.some(page => Boolean(page.nextCursor))
  };
}
