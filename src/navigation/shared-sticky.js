import { mapFeatures, mapParts } from './diagram-catalog.js';
const targets = new Set([...mapFeatures.keys(), ...mapParts.map(part => part.title)]);
const marker = 'ChangeLens · Shared sticky note';
export function stickyBody(target, content) {
  if (!targets.has(target) || typeof content !== 'string' || !content.trim() || content.length > 1200) throw new Error('Choose a part or feature and enter 1–1200 characters.');
  const paragraph = text => ({type:'paragraph', content:[{type:'text', text}]});
  return {body:{type:'doc', version:1, content:[paragraph(marker), paragraph(target), ...content.trim().split(/\r?\n/).map(text => text ? paragraph(text) : {type:'paragraph', content:[]})]}};
}
export function readStickies(page) {
  return (page.comments ?? []).flatMap(comment => {
    const paragraphs = comment.body?.content;
    if (!Array.isArray(paragraphs)) return [];
    const lines = paragraphs.map(p => (p.content ?? []).map(item => item.text ?? '').join(''));
    if (lines[0] !== marker || !targets.has(lines[1]) || !lines.slice(2).join('').trim()) return [];
    return [{ id:String(comment.id), target:lines[1], content:lines.slice(2).join('\n'), author:comment.author?.displayName || 'Jira user', created:comment.created }];
  });
}
const recordedFeatures = new Map([
  ['[ChangeLens checklist state v2]', ['Saved Review Checklists', 'Snapshot recorded']],
  ['[ChangeLens test report v1]', ['Team-Reported Test Evidence', 'Result reported']],
  ['[ChangeLens evidence request v1]', ['Team-Reported Test Evidence', 'Evidence requested']]
]);
export function readFeatureActivity(page) {
  return (page.comments ?? []).flatMap(comment => {
    const marker = comment.body?.content?.[0]?.content?.[0]?.text;
    const entry = recordedFeatures.get(marker);
    return entry ? [{name:entry[0], context:entry[1], author:comment.author?.displayName || 'Jira user', created:comment.created}] : [];
  });
}
