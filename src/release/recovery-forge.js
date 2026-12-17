import api, { getAppContext, route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { createHash } from 'node:crypto';
import { verifyEvidence } from './signed-evidence.js';
import { validateRecoveryReceipt } from './recovery-receipt.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const base = issue => 'cl-recovery:' + issue + ':';
const point = (issue, event) => 'cl-backup-proof:' + issue + ':' + hash([event.environment,event.provider,event.resource,event.recoveryPoint]);
const installed = () => getAppContext().installationAri.installationId;
function configs() {
  const entries = JSON.parse(process.env.CL_RECOVERY_BINDINGS || '[]');
  return Array.isArray(entries) ? entries.filter(item => item?.installationId === installed()).slice(0,20) : [];
}
const matches = (event, config) => event.installationId === config.installationId && event.projectId === String(config.projectId) &&
  event.environment === config.environment && event.provider === config.provider && event.resource === config.resource;

export async function receiveRecoveryReceipt(request) {
  if (request?.method !== 'POST' || typeof request.body !== 'string' || request.body.length > 12000) return { outputKey:'invalid' };
  try {
    const bound = [];
    for (const config of configs()) {
      try {
        const event = validateRecoveryReceipt(verifyEvidence(request.body.trim(),config.publicKey));
        if (matches(event,config)) bound.push([event,config]);
      } catch { /* Ignore invalid signatures and unbound statements. */ }
    }
    if (bound.length !== 1) return { outputKey:'invalid' };
    const [[event,config]] = bound;
    if (event.source && new URL(event.source).origin !== config.sourceOrigin) delete event.source;
    const result = await api.asApp().requestJira(route`/rest/api/3/issue/${event.issueKey}?fields=project`);
    if (!result.ok) return { outputKey: [403,404].includes(result.status) ? 'invalid' : 'unavailable' };
    const issue = await result.json();
    if (String(issue.fields?.project?.id) !== event.projectId || issue.key !== event.issueKey || !/^\d{1,20}$/.test(String(issue.id))) {
      return { outputKey:'invalid' };
    }
    const key = base(issue.id) + hash([event.environment,event.provider,event.resource,event.eventId]);
    const previous = await kvs.get(key);
    if (previous && hash(previous) !== hash(event)) return { outputKey:'invalid' };
    if (!previous) {
      if (event.operation === 'restore' && event.status === 'succeeded') {
        const source = await kvs.get(point(issue.id,event));
        if (!source || Date.parse(source.at) > Date.parse(event.at)) return { outputKey:'invalid' };
      }
      try { await kvs.set(key,event,{keyPolicy:'FAIL_IF_EXISTS'}); }
      catch (error) {
        const saved = await kvs.get(key);
        if (!saved) throw error;
        if (hash(saved) !== hash(event)) return { outputKey:'invalid' };
      }
    }
    if (event.operation === 'backup' && event.status === 'succeeded') {
      const proof = point(issue.id,event);
      try { await kvs.set(proof,{ at:event.at },{keyPolicy:'FAIL_IF_EXISTS'}); }
      catch (error) { if (!await kvs.get(proof)) throw error; }
    }
    return { outputKey:'accepted' };
  } catch { return { outputKey:'unavailable' }; }
}

export async function getRecoveryEvidence(context, environment) {
  try {
    const issue = context.extension.issue;
    const project = String(context.extension.project.id);
    const configured = configs().filter(item => String(item.projectId) === project && item.environment === environment);
    if (!configured.length) return { status:'unconfigured', rows:[] };
    const data = await kvs.query().where('key',WhereConditions.beginsWith(base(issue.id))).limit(50).getMany();
    const rows = data.results.map(item=>item.value).filter(event=>event.issueKey === issue.key &&
      configured.some(config=>matches(event,config))).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    const latest = operation => rows.find(row=>row.operation===operation && row.status==='succeeded') ?? null;
    return { status:data.nextCursor?'partial':'loaded', rows, backup:latest('backup'), restore:latest('restore') };
  } catch { return { status:'unavailable', rows:[] }; }
}
