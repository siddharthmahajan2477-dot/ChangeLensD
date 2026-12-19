import { currentCriterion, proofStatus } from '../release/proof-status.js';

function httpsSource(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch { return null; }
}

export function jiraBlockerSource(issue) {
  const self = httpsSource(issue?.self);
  if (!self || !/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(issue?.key ?? '')) return null;
  const rest = self.pathname.indexOf('/rest/api/');
  if (rest !== 0) return null;
  return new URL('/browse/' + issue.key, self.origin).href;
}

export function releaseBlockers(view, verdicts, issueSource) {
  const blockers = [];
  const coverageGaps = [];
  const jira = httpsSource(issueSource);
  function add(area, detail, source = jira?.href) {
    blockers.push({ area, detail, ...(source ? { source } : { coverage: 'Source link unavailable.' }) });
  }
  if (!view) coverageGaps.push('Release readiness coverage unavailable.');
  else {
    for (const reason of view.reasons ?? []) add('Release', reason);
    if (view.ci && view.ci.status !== 'ready') {
      const ci = httpsSource(view.ci.recovery?.link ?? view.ci.link);
      // Bitbucket evidence is read as the caller. A GitHub installation credential
      // cannot establish whether this individual may open the GitHub run.
      const source = view.provider === 'bitbucket' && ci?.hostname === 'bitbucket.org' ? ci.href : jira?.href;
      if (!ci || source !== ci.href) coverageGaps.push('Direct CI source access could not be confirmed. Open the Jira release review.');
      for (const reason of view.ci.reasons?.length ? view.ci.reasons : ['Required CI evidence is unavailable.']) add('CI', reason, source);
    }
    for (const { code, name } of view.checks?.reasons ?? []) add('Checklist', code.replaceAll('-', ' ') + (name ? ' · ' + name : ''));
    if (view.consumers && view.consumers.status !== 'ready') {
      add('Consumers', view.consumers.reason ?? 'Linked consumer readiness is ' + view.consumers.status + '.');
      if (view.consumers.status === 'unknown' || view.consumers.rows?.some(row => row.state === 'unknown')) {
        coverageGaps.push('Some linked consumer evidence is unavailable.');
      }
    }
    if (view.pact?.mode === 'required' && view.pact.status !== 'ready') {
      add('Compatibility', view.pact.message ?? 'Required compatibility evidence is ' + view.pact.status + '.');
    }
    if (view.passportEnabled && view.artifact?.status !== 'ready') {
      add('Artifact', view.artifact?.reason ?? 'Required signed artifact evidence is unavailable.');
    }
    if (view.target && !view.approval) {
      add('Approval', view.approvalStatus === 'unverifiable' ? 'Current approval could not be verified.' :
        'No current human approval is recorded for this snapshot.');
    }
    if (view.target && (!view.ci || !view.checks || !view.consumers)) coverageGaps.push('Some release evidence was not returned.');
  }
  if (!verdicts || !['found','none'].includes(verdicts.status)) coverageGaps.push('Acceptance-criterion coverage unavailable.');
  for (const row of verdicts?.criteria ?? []) {
    const criterion = currentCriterion(row, verdicts.maxAgeHours);
    if (criterion.verdict === proofStatus.verified) continue;
    const source = httpsSource(criterion.source);
    const authorizedRun = view?.provider === 'bitbucket' && source?.hostname === 'bitbucket.org' &&
      source.href === view.ci?.link;
    if (criterion.source && !authorizedRun) coverageGaps.push('Direct source access could not be confirmed for ' + criterion.name + '.');
    add('Acceptance criterion', [criterion.name, criterion.verdict, criterion.reason].filter(Boolean).join(' · '),
      authorizedRun ? source.href : jira?.href);
  }
  return { releaseStatus: view?.status ?? 'unavailable', releaseBlockers: blockers, coverageGaps };
}