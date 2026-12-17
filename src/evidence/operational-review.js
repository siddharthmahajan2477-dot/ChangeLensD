const marker = '[ChangeLens operational review v1]';

export const reviewKinds = {
  environment: {
    label: 'Environment and rollback plan',
    states: { planned: 'Planned', tested: 'Rollback tested', retired: 'Retired' }
  },
  workaround: {
    label: 'Temporary workaround or quarantine',
    states: { open: 'Open', extend: 'Extended', remove: 'Removed', replace: 'Replaced', escalate: 'Escalated' }
  },
  vulnerability: {
    label: 'Vulnerability impact decision',
    states: { investigating: 'Investigating', affected: 'Affected', unaffected: 'Not affected', fixed: 'Fixed' }
  }
};

const firstStates = new Set(['planned', 'open', 'investigating']);

function field(value, label, maximum, required = true) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.trim().length > maximum || (required && !value.trim())) {
    throw new Error(`${label} needs up to ${maximum} characters.`);
  }
  return value.trim();
}

export function operationalReview(input, approvedReviewer, now) {
  if (!Object.hasOwn(reviewKinds, input?.kind)) throw new Error('Choose a review record type.');
  const kind = reviewKinds[input.kind];
  if (!Object.hasOwn(kind.states, input.state)) throw new Error('Choose a state for this record type.');
  const reviewed = !firstStates.has(input.state);
  if (reviewed && !approvedReviewer) {
    throw new Error('A configured release approver must record this review outcome.');
  }
  const reference = field(input.reference, 'Review reference', 100);
  const owner = field(input.owner, 'Responsible owner', 160);
  const reason = field(input.reason, 'Plan or decision reason', 1800);
  const evidence = field(input.evidence, 'Evidence reference', 500, reviewed);
  const due = field(input.due, 'Review date', 10, input.kind === 'workaround');
  if (due) {
    const date = new Date(due + 'T00:00:00.000Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== due) {
      throw new Error('Enter a valid review date.');
    }
    if (['open','extend'].includes(input.state) && due < now.slice(0,10)) throw new Error('Choose a review date today or later.');
  }
  const lines = [
    marker, kind.label, `Reference: ${reference}`, `State: ${kind.states[input.state]}`,
    `Responsible owner (reported): ${owner}`, `Plan or reason: ${reason}`,
    ...(due ? [`Review date: ${due}`] : []),
    ...(evidence ? [`Evidence (team-reported): ${evidence}`] : [])
  ];
  return { body: { type: 'doc', version: 1, content: lines.map(text =>
    ({ type: 'paragraph', content: [{ type: 'text', text }] })) } };
}

function paragraphs(comment) {
  return comment?.body?.type === 'doc' && Array.isArray(comment.body.content)
    ? comment.body.content.map(item => item?.type === 'paragraph' && Array.isArray(item.content)
      ? item.content.map(child => child?.type === 'text' ? child.text ?? '' : '').join('') : '')
    : [];
}

export function openExceptions(data) {
  if (!Array.isArray(data?.comments)) throw new Error('Jira did not return the review comments.');
  const seen = new Set();
  const rows = [];
  const comments = data.comments.filter(comment => Number.isFinite(Date.parse(comment?.created)))
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  for (const comment of comments) {
    const [title, kind, referenceLine, state, owner, reason, reviewDate] = paragraphs(comment);
    if (title !== marker || kind !== reviewKinds.workaround.label || !referenceLine?.startsWith('Reference: ')) continue;
    const reference = referenceLine.slice('Reference: '.length);
    if (!reference || seen.has(reference)) continue;
    seen.add(reference);
    if ((comment.updated && Date.parse(comment.updated) !== Date.parse(comment.created)) ||
        !owner?.startsWith('Responsible owner (reported): ') || !reason?.startsWith('Plan or reason: ') ||
        !['State: Open', 'State: Extended'].includes(state)) continue;
    const due = /^Review date: (\d{4}-\d{2}-\d{2})$/.exec(reviewDate ?? '')?.[1];
    const date = Date.parse(due + 'T00:00:00Z');
    if (Number.isFinite(date) && new Date(date).toISOString().slice(0, 10) === due) rows.push({reference, due});
  }
  return {rows, partial: !Number.isInteger(data.total) || data.total > data.comments.length};
}

export function recentOperationalReviews(data) {
  if (!Array.isArray(data?.comments)) throw new Error('Jira did not return the review comments.');
  const rows = [];
  for (const comment of data.comments) {
    const [title, ...lines] = paragraphs(comment);
    if (title === marker) rows.push({ commentId: comment.id, author: comment.author?.displayName ?? 'Unavailable',
      at: comment.created ?? null, text: lines.join('\n').slice(0, 4000) });
  }
  return { rows, partial: !Number.isInteger(data.total) || data.total > data.comments.length };
}
