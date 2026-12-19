const linkedStates = new Set(['Result not received', 'Inconclusive', 'Regression reproduced', 'Verified']);

export function tasksForIssue(data,release) {
  if (data.status !== 'found' && data.status !== 'none') return [{
    title: 'Review saved acceptance criteria',
    complete: false,
    feature: 'Saved Review Checklists',
    detail: 'Checklist evidence unavailable.'
  }, ...(release?.tasks ?? [])];
  const tasks = [{
    title: 'Save acceptance criteria',
    complete: data.status === 'found' && data.criteria.length > 0,
    feature: 'Saved Review Checklists',
    detail: data.criteria.length + ' saved criteria'
  }];
  for (const criterion of data.criteria) {
    tasks.push({
      title: criterion.name + ' · Record test reference',
      complete: linkedStates.has(criterion.verdict) || (criterion.verdict === 'Unavailable' && Boolean(criterion.proofAt)),
      feature: 'Saved Review Checklists',
      detail: criterion.verdict
    }, {
      title: criterion.name + ' · Verify candidate',
      complete: criterion.verdict === 'Verified' && Boolean(data.commit) && criterion.commit === data.commit,
      feature: criterion.feature,
      detail: criterion.reason
    });
  }
  if (release?.artifact && release.commit) tasks.push({
    title:'Approve release artifact',
    complete: Boolean(release.status==='ready' && release.approval?.at && release.commit===data.commit && release.runId && release.runId===data.runId),
    feature:'Release Readiness Dashboard',
    detail:release.artifact+' · '+release.commit
  });
  return tasks.concat(release?.tasks || []);
}
