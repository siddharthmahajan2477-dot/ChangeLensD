import { evaluateReadiness } from '../domain/change-workflow.mjs';
const marker = '[ChangeLens review v1]';
const validStatuses = new Set(['pass', 'fail', 'pending', 'unknown']);
function optionalContext(value) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > 120 || /[\r\n]/.test(value)) throw new Error('Use up to 120 characters for revisions and environments.');
  return value.trim();
}
export function validateChecklist(input) {
  if (!Array.isArray(input?.checks) || input.checks.length < 1 || input.checks.length > 20) throw new Error('Add between 1 and 20 checks.');
  const target = { revision: optionalContext(input.target?.revision), environment: optionalContext(input.target?.environment) };
  const checks = input.checks.map((item, index) => {
    if (typeof item?.name !== 'string' || !item.name.trim() || item.name.trim().length > 200) throw new Error('Each check needs a name of at most 200 characters.');
    if (!validStatuses.has(item.status)) throw new Error('Select a valid result for every check.');
    if (typeof item.reference !== 'string' || item.reference.trim().length > 2000) throw new Error('Invalid evidence reference.');
    const reference = item.reference.trim();
    const revision = optionalContext(item.revision);
    const environment = optionalContext(item.environment);
    return { id: String(index + 1), name: item.name.trim(), status: item.status, reference, revision, environment,
      required: true, evidenceRequired: true, codeRevisionSensitive: Boolean(target.revision),
      evidence: { reference, codeRevision: revision, environment } };
  });
  return { checks, target, result: evaluateReadiness(checks, { codeRevision: target.revision, environment: target.environment }) };
}
export function validateDecision(input) {
  if (!['proceed', 'hold', 'needs-review'].includes(input?.decision)) throw new Error('Select a decision.');
  if (typeof input?.reason !== 'string' || !input.reason.trim() || input.reason.trim().length > 2000) throw new Error('A decision reason is required, up to 2000 characters.');
  return { decision: input.decision, reason: input.reason.trim() };
}
export function reviewComment(lines) {
  return { body: { type: 'doc', version: 1, content: [marker, ...lines].map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) } };
}
export function assessmentComment(assessment) {
  const labels = { ready: 'All provided checks passed with references', blocked: 'Blocked by failed or pending checks', unknown: 'Unknown: information or evidence missing' };
  const lines = ['Checklist snapshot — team-reported, not independently verified', `Checklist outcome: ${labels[assessment.result.status]}`];
  if (assessment.target?.revision || assessment.target?.environment) {
    lines.push(`Release target: revision ${assessment.target.revision || 'unspecified'}, environment ${assessment.target.environment || 'unspecified'}`);
  }
  for (const check of assessment.checks) {
    const reason = assessment.result.reasons.find(item => item.checkId === check.id);
    const context = [check.revision && `revision ${check.revision}`, check.environment && `environment ${check.environment}`].filter(Boolean);
    lines.push(`${check.name}: ${check.status}; evidence: ${check.reference || 'not provided'}${context.length ? '; ' + context.join(', ') : ''}${reason ? '; ' + reason.code : ''}`);
  }
  lines.push('This snapshot is not a release authorization and can become outdated.');
  return reviewComment(lines);
}
export function decisionComment(decision, authorized = false) {
  return reviewComment([`Human decision recorded: ${decision.decision}`, `Reason: ${decision.reason}`,
    authorized ? 'The author matched the configured project approver list at the time of recording. Release execution is tracked separately.'
      : 'Recorded as a Jira comment by the current user; authorization and release execution are not verified by ChangeLens.']);
}
