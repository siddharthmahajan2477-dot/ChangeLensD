export const canonicalSummary = value => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';

export function possibleDuplicates(summary, issues) {
  if (typeof summary !== 'string' || !summary.trim() || summary.length > 255 || !Array.isArray(issues)) throw new Error('Enter a valid summary.');
  const target = canonicalSummary(summary);
  return issues.filter((issue) => issue?.fields?.summary && canonicalSummary(issue.fields.summary) === target).map((issue) => ({ key: issue.key, summary: issue.fields.summary, status: issue.fields.status?.name ?? 'Unknown' }));
}

export function crossChannelCandidates(summary, data, excludeKey, reference = '') {
  if (!Array.isArray(data?.issues)) throw new Error('Jira returned an invalid search response.');
  const issues = data.issues.filter(issue => issue?.key !== excludeKey && /^[A-Z][A-Z0-9_]*-\d+$/.test(issue?.key ?? ''));
  const channels = new Map(issues.map(issue => {
    const labels = Array.isArray(issue.fields?.labels) ? issue.fields.labels : [];
    return [issue.key, labels.includes('changelens-source-form') ? 'ChangeLens form' :
      labels.some(label => /^cl-email-[a-f\d]{64}$/.test(label)) ? 'Email intake' : 'Jira or other source'];
  }));
  const sameSummary = new Map(possibleDuplicates(summary, issues).map(item => [item.key, item]));
  if (reference) for (const issue of issues) {
    if (Array.isArray(issue.fields?.labels) && issue.fields.labels.includes(`cl-change-${reference}`)) {
      sameSummary.set(issue.key, { key: issue.key, summary: issue.fields.summary ?? '', status: issue.fields.status?.name ?? 'Unknown' });
    }
  }
  return {
    matches: [...sameSummary.values()].map(item => ({ ...item, channel: channels.get(item.key) })),
    scanned: issues.length, partial: data.isLast !== true || Boolean(data.nextPageToken)
  };
}
