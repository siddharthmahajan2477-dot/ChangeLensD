import api,{route} from '@forge/api';
import {bitbucketTarget,readBitbucket} from './read.js';
import {getGraphPullRequests} from '../graph/forge.js';
import {parseRemoteLinks} from '../evidence/remote-links.js';
import {scanDiff,unavailable} from './pr-warnings.js';

function targetFor(link) {
  const match = /^https:\/\/bitbucket\.org\/([^/?#]+)\/([^/?#]+)\/pull-requests\/([1-9]\d*)\/?(?:[?#].*)?$/i.exec(link);
  if (!match) return null;
  try {return bitbucketTarget({workspace:match[1],repository:match[2],number:match[3],kind:'pull-request'});}
  catch {return null;}
}
async function inspect(target,account) {
  const get = (path,accept)=>account.fetch(path,{method:'GET',redirect:'manual',headers:{Accept:accept}});
  try {
    const pr = await readBitbucket(target,path=>get(path,'application/json'));
    if (pr.status !== 'available') return unavailable();
    let response = await get(target.path+'/diff','text/plain');
    if ([301,302,303,307,308].includes(response.status)) {
      const url = new URL(response.headers.get('location'),'https://api.bitbucket.org'+target.path+'/diff');
      const prefix = target.path.split('/pullrequests/')[0]+'/diff/';
      if (url.origin !== 'https://api.bitbucket.org' || url.username || url.password || !url.pathname.startsWith(prefix)) return unavailable();
      response = await get(url.pathname+url.search,'text/plain');
    }
    if (response.status !== 200 || Number(response.headers.get('content-length'))>512000 ||
        /json|html/i.test(response.headers.get('content-type')||'')) return unavailable();
    return {...scanDiff(await response.text()),review:{title:pr.title,state:pr.state,commit:pr.commit,approvals:pr.approvals,changesRequested:pr.changesRequested}};
  } catch {return unavailable();}
}
export async function getLinkedWarnings({context,payload}) {
  const ref = context.extension.issue?.id || payload.issueKey;
  const jira = api.asUser();
  if (!ref) return {rows:[],notice:'Choose a Jira issue.'};
  const response = await jira.requestJira(route`/rest/api/3/issue/${ref}?fields=project`);
  if (!response.ok) throw Error('Issue unavailable.');
  const issue = await response.json();
  if (String(issue.fields?.project?.id)!==String(context.extension.project.id)) throw Error('Choose a project issue.');
  const scoped = {...context,extension:{...context.extension,issue:{id:issue.id,key:issue.key}}};
  const [graph,remote] = await Promise.all([
    getGraphPullRequests({context:scoped}).catch(()=>null),
    jira.requestJira(route`/rest/api/3/issue/${issue.id}/remotelink`).then(async r=>r.ok?parseRemoteLinks(await r.json()):null).catch(()=>null)
  ]);
  const unique = new Map();
  for (const link of [...(graph?.requests||[]),...(remote||[])]) {
    const target = targetFor(link.url);
    if (target) unique.set(target.path,target);
  }
  if (!unique.size) return {rows:[],notice:'No readable Bitbucket PR link was found on this issue.'};
  let account;
  if (process.env.CL_BITBUCKET_ENABLED==='true') account=jira.withProvider('changelens-bitbucket','bitbucket-cloud-api');
  const authorized = account && await account.hasCredentials();
  const rows = await Promise.all([...unique.values()].slice(0,3).map(async target=>({
    link:target.link,...(authorized?await inspect(target,account):unavailable('Authorize Bitbucket in Connections.'))
  })));
  const partial = unique.size>3 || !remote || graph?.status!=='ok' || graph.hasMore || graph.omitted;
  return {rows,notice:partial?'Showing up to three visible PRs. Link discovery may be incomplete.':''};
}
