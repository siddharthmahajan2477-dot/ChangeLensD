const renderId = /^srv-[a-z0-9]{8,64}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const vercelProject = /^prj_[a-zA-Z0-9]{8,64}$/;
const vercelTeam = /^team_[a-zA-Z0-9]{8,64}$/;
const domain = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const deploymentId = /^[a-zA-Z0-9_-]{8,128}$/;
const sha = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i;
const unavailable = () => ({status:'unavailable',reason:'The provider did not confirm a unique current deployment.'});

export const hostingServices = {
  northflank: {origin:'https://api.northflank.com',label:'Northflank',path:cfg =>
    [cfg.project,cfg.service].every(part=>typeof part === 'string' && /^[a-z0-9][a-z0-9-]{0,127}$/.test(part))
      ? '/v1/projects/'+cfg.project+'/services/'+cfg.service+'/deployments' : null},
  heroku: {origin:'https://api.heroku.com',label:'Heroku',path:cfg =>
    uuid.test(cfg.app) ? '/apps/' + cfg.app + '/releases' : null,
    request:token=>({headers:{Authorization:'Bearer '+token,Accept:'application/vnd.heroku+json; version=3',Range:'version ..; order=desc, max=50'}})},
  railway: {origin:'https://backboard.railway.com',label:'Railway',path:cfg =>
    uuid.test(cfg.service) && uuid.test(cfg.providerEnvironment) ? '/graphql/v2' : null,
    request:(token,cfg)=>({method:'POST',headers:{'Project-Access-Token':token,'Content-Type':'application/json'},
      body:JSON.stringify({query:'query Status($serviceId: String!, $environmentId: String!) { projectToken { environmentId } serviceInstance(serviceId: $serviceId, environmentId: $environmentId) { latestDeployment { id status } } }',
        variables:{serviceId:cfg.service,environmentId:cfg.providerEnvironment}})})},
  fly: {origin:'https://api.machines.dev',label:'Fly.io Machines',path:cfg =>
    /^[a-z0-9][a-z0-9-]{0,62}$/.test(cfg.app) ? '/v1/apps/' + cfg.app + '/machines' : null},
  digitalocean: {origin:'https://api.digitalocean.com',label:'DigitalOcean App Platform',path:cfg =>
    uuid.test(cfg.app) ? '/v2/apps/' + cfg.app : null},
  'cloudflare-pages': {origin:'https://api.cloudflare.com',label:'Cloudflare Pages',path:cfg =>
    /^[a-f0-9]{32}$/i.test(cfg.account) && /^[a-z0-9][a-z0-9-]{0,57}$/.test(cfg.project)
      ? '/client/v4/accounts/' + cfg.account + '/pages/projects/' + cfg.project : null},
  cloudflare: {origin:'https://api.cloudflare.com',label:'Cloudflare Workers',path:cfg =>
    /^[a-f0-9]{32}$/i.test(cfg.account) && /^[a-z0-9][a-z0-9-]{0,62}$/.test(cfg.script)
      ? '/client/v4/accounts/' + cfg.account + '/workers/scripts/' + cfg.script + '/deployments' : null},
  render: {origin:'https://api.render.com',label:'Render',path:cfg =>
    renderId.test(cfg.service) ? '/v1/services/' + cfg.service + '/deploys?limit=20' : null},
  vercel: {origin:'https://api.vercel.com',label:'Vercel',path:cfg =>
    vercelProject.test(cfg.project) && vercelTeam.test(cfg.team) && domain.test(cfg.hostname)
      ? '/v13/deployments/' + cfg.hostname + '?withGitRepoInfo=true&teamId=' + cfg.team : null},
  netlify: {origin:'https://api.netlify.com',label:'Netlify',path:cfg =>
    uuid.test(cfg.site) ? '/api/v1/sites/' + cfg.site : null}
};

function renderDeployment(response) {
  if (!Array.isArray(response)) return null;
  const live = response.map(item => item?.deploy).filter(deploy => deploy?.status === 'live');
  return live.length === 1 ? {id:live[0].id,commit:live[0].commit?.id,scope:'Current live deployment'} : null;
}

function vercelDeployment(response,cfg) {
  if (response?.projectId !== cfg.project || response.readyState !== 'READY' ||
      response.readySubstate !== 'PROMOTED' || response.target !== 'production' ||
      !Array.isArray(response.alias) || !response.alias.some(alias => typeof alias === 'string' &&
        alias.toLowerCase() === cfg.hostname.toLowerCase())) return null;
  return {id:response.id,commit:response.gitSource?.sha,scope:'Promoted deployment serving the configured hostname'};
}

function netlifyDeployment(response,cfg) {
  const deploy = response?.published_deploy;
  if (response?.id !== cfg.site || deploy?.site_id !== cfg.site || deploy.state !== 'ready' ||
      !Number.isFinite(Date.parse(deploy.published_at))) return null;
  return {id:deploy.id,commit:deploy.commit_ref,scope:'Current published site deployment'};
}

function digitalOceanDeployment(response,cfg) {
  const app = response?.app;
  const deploy = app?.active_deployment;
  return app?.id === cfg.app && deploy?.phase === 'ACTIVE'
    ? {id:deploy.id,scope:'Active app deployment'} : null;
}

function cloudflareDeployment(response) {
  const deploy = response?.result?.deployments?.[0];
  const versions = deploy?.versions;
  if (response?.success !== true || !Array.isArray(versions) || !versions.length || versions.length > 10 ||
      versions.some(row => !uuid.test(row?.version_id ?? '') || !Number.isFinite(row.percentage) ||
        row.percentage <= 0 || row.percentage > 100) ||
      new Set(versions.map(row=>row.version_id)).size !== versions.length ||
      Math.abs(versions.reduce((sum,row)=>sum+row.percentage,0)-100) > 1e-8) return null;
  return {id:deploy.id,scope:'Active Workers traffic split',
    versions:versions.map(row=>({id:row.version_id,percent:row.percentage}))};
}

function cloudflarePagesDeployment(response,cfg) {
  const project = response?.result;
  const deploy = project?.canonical_deployment;
  if (response?.success !== true || project?.name !== cfg.project ||
      deploy?.environment !== 'production' || deploy.latest_stage?.name !== 'deploy' ||
      deploy.latest_stage.status !== 'success' || !Array.isArray(deploy.aliases) ||
      !deploy.aliases.includes('https://' + cfg.project + '.pages.dev')) return null;
  return {id:deploy.id,commit:deploy.deployment_trigger?.metadata?.commit_hash,scope:'Canonical Pages production deployment'};
}

function herokuDeployment(response,cfg) {
  if (!Array.isArray(response)) return null;
  const current = response.filter(row=>row?.current === true);
  const release = current[0];
  return current.length === 1 && release.app?.id === cfg.app && release.status === 'succeeded'
    ? {id:release.id,scope:'Current successful Heroku release'} : null;
}

function railwayDeployment(response,cfg) {
  const deployment = response?.data?.serviceInstance?.latestDeployment;
  return !response?.errors?.length && response?.data?.projectToken?.environmentId === cfg.providerEnvironment &&
    typeof deployment?.status === 'string' && /^[A-Z_]{2,30}$/.test(deployment.status)
    ? {id:deployment.id,scope:'Latest Railway deployment status: '+deployment.status} : null;
}

function flyMachines(response) {
  if (!Array.isArray(response) || response.length > 100) return null;
  const machines = response.filter(row=>row?.state === 'started');
  if (!machines.length || machines.some(row=>!deploymentId.test(row.id ?? '') ||
      !/^sha256:[a-f0-9]{64}$/.test(row.image_ref?.digest ?? '')) ||
      new Set(machines.map(row=>row.id)).size !== machines.length) return null;
  return {machines:machines.map(row=>({id:row.id,digest:row.image_ref.digest})),scope:'Started machine inventory'};
}

function northflankDeployments(response) {
  if (!Array.isArray(response?.data?.deployments)) return null;
  const active = response.data.deployments.filter(row=>row?.active === true);
  if (!active.length || active.length > 2 || active.some(row=>!deploymentId.test(row.id)) ||
      new Set(active.map(row=>row.id)).size !== active.length) return null;
  return {activeDeployments:active.map(row=>({id:row.id,role:['stable','canary'].includes(row.releaseType)?row.releaseType:null})),
    scope:'Active Northflank deployments'};
}

const read = {northflank:northflankDeployments,heroku:herokuDeployment,railway:railwayDeployment,fly:flyMachines,render:renderDeployment,vercel:vercelDeployment,netlify:netlifyDeployment,
  digitalocean:digitalOceanDeployment,cloudflare:cloudflareDeployment,'cloudflare-pages':cloudflarePagesDeployment};
export async function inspectHostedDeployment(config, get) {
  if (!Object.hasOwn(hostingServices,config.provider)) return unavailable();
  const provider = hostingServices[config.provider];
  const path = provider?.path(config);
  if (!path || typeof config.token !== 'string') return unavailable();
  const tokenBody = config.provider === 'fly' ? config.token.replace(/^FlyV1 /,'') : config.token;
  if (!tokenBody || /[^\x21-\x7e]/.test(tokenBody)) return unavailable();
  const row = read[config.provider](await get(provider.origin+path,config.token,provider.request?.(config.token,config)),config);
  if (row?.activeDeployments) return {status:'observed',provider:provider.label,checkedAt:new Date().toISOString(),
    scope:row.scope,activeDeployments:row.activeDeployments,reason:'Northflank reports these deployments as serving traffic.'};
  if (row?.machines) return {status:'observed',provider:provider.label,checkedAt:new Date().toISOString(),
    scope:row.scope,machines:row.machines,reason:'The provider reported these started machines and their image digests.'};
  if (!deploymentId.test(row?.id ?? '')) return unavailable();
  return {status:'observed',provider:provider.label,checkedAt:new Date().toISOString(),scope:row.scope,
    deploymentId:row.id,...(row.versions ? {versions:row.versions} : {}),commit:sha.test(row.commit ?? '') ? row.commit.toLowerCase() : null,
    reason:'The provider reported this deployment ID. Artifact digest comparison is unavailable for this connection.'};
}
