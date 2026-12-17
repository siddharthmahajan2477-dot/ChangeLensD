import { validCloudEnvironment } from './cloud-connection.js';

const id=/^[1-9]\d{0,29}$/;
const run=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
export const appSailName=value=>typeof value==='string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(value);
export function validateAppSailRun(input,now=Date.now()) {
  if (!input || input.kind!=='appsail-cli-run' || input.stage!=='Development' ||
      typeof input.installationId!=='string' || !/^[a-f0-9-]{36}$/.test(input.installationId) ||
      typeof input.projectId!=='string' || !/^\d{1,20}$/.test(input.projectId) ||
      typeof input.issueKey!=='string' || !/^[A-Z][A-Z0-9_]{0,29}-\d{1,15}$/.test(input.issueKey) ||
      !validCloudEnvironment(input.environment) ||
      ![input.zohoOrg,input.zohoProject,input.zohoService].every(value=>typeof value==='string' && id.test(value)) ||
      !appSailName(input.serviceName) || !['us','eu','in','au','ca','jp','sa'].includes(input.dataCenter) ||
      typeof input.runId!=='string' || !run.test(input.runId) ||
      typeof input.commit!=='string' || !/^[a-f0-9]{40}$/.test(input.commit) ||
      !Number.isInteger(input.exitCode) || input.exitCode<0 || input.exitCode>255) throw Error('Invalid AppSail deployment attempt.');
  const at=typeof input.at==='string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(input.at) ? Date.parse(input.at) : NaN;
  if (!Number.isFinite(at) || at>now+60000 || now-at>30*86400000) throw Error('Invalid AppSail deployment attempt timestamp.');
  const {kind,stage,installationId,projectId,issueKey,environment,zohoOrg,zohoProject,zohoService,serviceName,dataCenter,runId,commit,exitCode}=input;
  return {kind,stage,installationId,projectId,issueKey,environment,zohoOrg,zohoProject,zohoService,serviceName,dataCenter,runId,commit,
    exitCode,status:exitCode===0?'succeeded':'failed',at:new Date(at).toISOString()};
}

export function matchesAppSailRun(run,connection,binding) {
  return Boolean(connection?.provider==='zoho-appsail' && connection.zohoEnvironment.toLowerCase()==='development' &&
    binding?.connectionVersion===connection.checkedAt && binding.serviceName===run.serviceName &&
    connection.environment===run.environment && connection.zohoOrg===run.zohoOrg &&
    connection.zohoProject===run.zohoProject && connection.zohoService===run.zohoService &&
    connection.zohoDataCenter.toLowerCase()===run.dataCenter);
}

export function appSailLatestDecision(previous,next) {
  if (!previous) return 'store';
  if (previous.runId===next.runId) return JSON.stringify(previous)===JSON.stringify(next) ? 'duplicate' : 'reject';
  if (previous.at===next.at) return 'reject';
  return previous.at>next.at ? 'older' : 'store';
}
