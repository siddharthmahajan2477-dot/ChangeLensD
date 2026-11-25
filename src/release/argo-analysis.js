export function argoOutcome(run, correlation) {
  if (run?.kind !== 'AnalysisRun' || typeof run?.apiVersion !== 'string' ||
      !run.apiVersion.startsWith('argoproj.io/') || typeof run.metadata?.uid !== 'string') {
    throw new Error('An Argo AnalysisRun from the trusted rollout controller is required.');
  }
  const annotations = run.metadata.annotations;
  if (!annotations || annotations['changelens.io/artifact-digest'] !== correlation?.subject?.artifact ||
      annotations['changelens.io/environment'] !== correlation?.subject?.environment ||
      annotations['changelens.io/deployment-id'] !== correlation?.deploymentId ||
      annotations['changelens.io/approval'] !== correlation?.approval) {
    throw new Error('AnalysisRun annotations do not match the deployed artifact and approval.');
  }
  const phase = run.status?.phase;
  if (!['Successful', 'Failed', 'Inconclusive', 'Error'].includes(phase)) throw new Error('Wait for a terminal analysis result.');
  const results = Array.isArray(run.status?.metricResults) ? run.status.metricResults : [];
  if (results.length > 20) throw new Error('Analysis contains more than 20 metrics.');
  const timestamps = [];
  const metrics = results.map(item => {
    const last = item.measurements?.at(-1);
    for (const measurement of item.measurements ?? []) {
      if (Number.isFinite(Date.parse(measurement.finishedAt))) timestamps.push(Date.parse(measurement.finishedAt));
    }
    const rules = run.spec?.metrics?.find(metric => metric.name === item.name);
    const threshold = [rules?.successCondition && `Pass: ${rules.successCondition}`,
      rules?.failureCondition && `Fail: ${rules.failureCondition}`].filter(Boolean).join(' | ').slice(0, 150) || null;
    const value = typeof last?.value === 'string' && /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(last.value)
      ? Number(last.value) : null;
    return { name: item.name, status: item.phase === 'Successful' ? 'passed' : item.phase === 'Failed' ? 'failed' : 'inconclusive',
      value: Number.isFinite(value) ? value : null, threshold };
  });
  const finished = Date.parse(run.status?.completedAt);
  if (Number.isFinite(finished)) timestamps.push(finished);
  if (!timestamps.length) throw new Error('AnalysisRun evidence needs a recorded finish time.');
  const terminated = run.spec?.terminate === true;
  if (phase === 'Successful' && !terminated && (!metrics.length || metrics.some(metric => metric.status !== 'passed'))) {
    throw new Error('A successful analysis must have at least one passing metric and no inconclusive or failed metrics.');
  }
  return { kind: 'rollout', subject: correlation.subject, approval: correlation.approval, deploymentId: correlation.deploymentId,
    eventId: run.metadata.uid, state: phase === 'Successful' && !terminated ? 'healthy' : phase === 'Failed' ? 'failed' : 'inconclusive',
    at: new Date(Math.max(...timestamps)).toISOString(), runUrl: correlation.runUrl ?? null, metrics };
}
