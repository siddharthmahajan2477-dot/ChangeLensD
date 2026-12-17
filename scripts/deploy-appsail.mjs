import {spawnSync} from 'node:child_process';
import {signEvidence,publicKeyForPrivate} from '../src/release/signed-evidence.js';
import {validateAppSailRun} from '../src/release/zoho-deployment-run.js';

try {
  const env=process.env;
  const [buildPath,stack,platform,command,extra]=process.argv.slice(2);
  if (!buildPath || !stack || !platform || !command || extra) throw Error('Usage: node scripts/deploy-appsail.mjs BUILD_PATH STACK PLATFORM START_COMMAND');
  const endpoint=new URL(env.CL_APPSAIL_OUTCOME_URL);
  if (endpoint.protocol!=='https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      !/^[0-9a-f-]+\.webtrigger\.atlassian\.app$/i.test(endpoint.hostname)) throw Error('Use the AppSail result URL from Jira.');
  publicKeyForPrivate(env.CL_APPSAIL_PRIVATE_KEY);
  const base={kind:'appsail-cli-run',stage:'Development',installationId:env.CL_INSTALLATION_ID,projectId:env.CL_PROJECT_ID,
    issueKey:env.CL_ISSUE_KEY,environment:env.CL_ENVIRONMENT,zohoOrg:env.ZOHO_ORG_ID,zohoProject:env.ZOHO_PROJECT_ID,
    zohoService:env.ZOHO_APPSAIL_ID,serviceName:env.ZOHO_APPSAIL_NAME,dataCenter:env.ZOHO_DC,runId:env.CL_CI_RUN_ID,commit:env.CL_COMMIT};
  validateAppSailRun({...base,at:new Date().toISOString(),exitCode:0});
  if (!env.CATALYST_TOKEN) throw Error('Set the Catalyst CI token.');
  const version=spawnSync('catalyst',['--version'],{encoding:'utf8',timeout:10000});
  if(version.error || version.status!==0 || version.stdout.trim()!=='1.30.0') throw Error('Install the tested zcatalyst-cli@1.30.0 in CI.');
  const {CL_APPSAIL_PRIVATE_KEY:_signingKey,...childEnv}=env;
  const attempt=spawnSync('catalyst',['deploy','appsail','--name',base.serviceName,'--build-path',buildPath,
    '--stack',stack,'--platform',platform,'--command',command,'--project',base.zohoProject,'--org',base.zohoOrg,
    '--dc',base.dataCenter,'--token',env.CATALYST_TOKEN],{stdio:'inherit',env:childEnv});
  if (attempt.error || attempt.signal || !Number.isInteger(attempt.status)) throw Error('Catalyst did not return a terminal exit code.');
  process.exitCode=attempt.status;
  const statement=validateAppSailRun({...base,exitCode:attempt.status,at:new Date().toISOString()});
  const token=signEvidence(statement,env.CL_APPSAIL_PRIVATE_KEY);
  for (let tryNumber=0;tryNumber<3;tryNumber++) {
    const result=await fetch(endpoint,{method:'POST',body:token,redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'text/plain; charset=utf-8'}}).catch(()=>null);
    if(result?.status===200) {
      console.log('Jira accepted the signed AppSail deployment command result.');
      break;
    }
    if(tryNumber===2 || (result && result.status<500)) throw Error('Jira did not accept the signed AppSail result.');
  }
} catch(error) {
  console.error(error.message);
  process.exitCode ||= 1;
}
