import {captureEdit} from './edit-receipts.js';
import {kvs} from '@forge/kvs';
import {acquireLease} from './storage-lease.js';
import {auditedOperation, auditedWrite, requestDigest} from './review-journal.js';
import {isolate, isolated, isolatedStore, isolatedKeys, inStorageSession} from './isolated-storage.js';
import {reserveWrite, WriteWindowFull} from './write-window.js';
import api,{route} from '@forge/api';
import {needsToken} from '../navigation/action-kind.js';
import {issueToken,consumeToken} from './action-context.js';
const forbidden = new Set(['__proto__','prototype','constructor','isAdmin','roleOverride','bypassApproval','auditHash','prevHash','actorId','approvedBy']);
const identifiers = new Set(['issueKey','projectKey','recordId','viewId','accountId']);
const unsafeId = /[\s/\\*?#\x00-\x1f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]|\.\./u;
function invalid(){throw new Error('Invalid request.');}
function inspect(value, depth, key){
 if(depth>5)invalid();
 if(value===null)return;
 if(identifiers.has(key)){
   if(typeof value!=='string'||unsafeId.test(value)||value!==value.normalize('NFKC')||(key!=='accountId'&&value.includes(':')))invalid();
 }
 if(typeof value==='string'){if(value.length>200000)invalid();return;}
 if(typeof value==='boolean'||Number.isFinite(value))return;
 if(Array.isArray(value)){if(value.length>50)invalid();for(const item of value)inspect(item,depth+1,'');return;}
 if(typeof value!=='object'||![null,Object.prototype].includes(Object.getPrototypeOf(value)))invalid();
 const keys=Object.keys(value);if(keys.length>100)invalid();
 for(const field of keys){if(forbidden.has(field))invalid();inspect(value[field],depth+1,field);}
}
const fields = Object.fromEntries(Object.entries({
 jiraCrm:['action','revision','accountId','enabled','confirmAudience','name','owner','confirm','role','email','recordId','text','title','due','completed','issueKey'],
 discoverLinkedCandidates:[],notifyCurrentAssignee:[],createSubtask:['issueType','summary','dueDate','assignee'],
 submitChange:['issueType','summary','service','reason','priority','assignee','deadline','evidence','changeReference','duplicateReview'],
 saveReview:['kind','checks','target','baseCommentId','decision','reason'],addEvidenceReport:['test','status','reference','notes','revision','environment'],
 saveReleaseTarget:['commit','runId','stepId','buildAttestation','artifact','pullRequest'],
 saveReleasePolicy:['provider','githubRepoId','githubJobName','workspace','repository','repoUuid','branch','environment','selector','stepName','configSource','minTests','maxAgeHours','requireConsumerReview','passportEnabled','buildKey','deploymentKey','rolloutKey','pactMode','pactEnvironment'],
 getAutomationSettings:[],saveAutomationSettings:['mode','custom'],saveWorkflowSettings:['rules','approvers'],saveChecklistTemplate:['checks'],saveIntakeConfig:['enabled','scope','issueTypeIds'],
 setSelfReminderPreferences:['enabled','timeZone','windowDays','escalationRecipient'],retryRateLimitedReminder:['id'],
 requestReviewEvidence:['checks','context'],getBitbucketContext:['kind','workspace','repository','number','commit'],
 issueReleasePassport:['digest'],lookupReportedIssue:['issueKey'],getConfluencePage:['pageId'],
 getGraphPullRequests:[],acknowledgeOwnership:[],getOwnerAcknowledgement:[],getIntakeReceipt:[],getIntakeConfig:[],
 getReminderHistory:[],getSelfReminderPreferences:[],getReleasePolicy:[],checkReleaseConnection:['provider'],saveGitHubCredential:['token'],saveGitHubAppConnection:['appId','installationId','privateKey'],savePactCredential:['origin','provider','token'],
 getAiPolicy:[],saveAiConnectionPolicy:['read','comment'],getAiIssueActivity:['issueKey'],approveAiComment:['issueKey','draftId'],
 saveAppSailRunBinding:['environment','publicKey'],getCloudConnections:[],manageCloudConnection:['action','provider','environment','config','expectedVersion'],
 saveCloudHealth:['environment','endpoint'],getCloudReview:['issueKey','environment','live','health'],
 requestCloudRollback:['issueKey','environment','receipt'],approveCloudRollback:['issueKey','environment','requestId'],cancelCloudRollback:['issueKey','environment','requestId'],recordCloudReview:['issueKey','environment','receipt','digest','revision'],
 recordEvidenceReviewStart:[],getDeployProvenance:[],getReleaseReadiness:[],getReleaseOutcomes:[],getArgoConnectionSetup:[],explainRelease:[],getIssueDuplicateReview:[],getEmailRecovery:[],listGmailMessages:[],createIssueFromGmail:['messageId','issueTypeId'],getEmailIntakeSetup:[],saveEmailIntakeSetup:['issueTypeId','allowedSenders','receiver'],
 getOperationalTrends:[],emailThreadStatus:[],exportReleaseApprovals:[],
 getDiagramActivity:['issueKey'],saveDiagramSticky:['target','content','issueKey'],
 getSubtaskFields:['issueType'],getFields:['issueType'],searchAssignees:['query'],
 findPossibleDuplicates:['summary'],escalateOverdueIssue:['recipient','confirmed'],
 setConsumerMapping:['key','state','pacticipant'],recordOperationalReview:['kind','state','reference','owner','reason','due','evidence'],
 createPrivateNote:['recipient','envelope','hours'],openPrivateNote:['code','verifier'],
 revokePrivateNote:['code'],getPrivateNoteHistory:['code'],saveConfluenceProposal:['pageId','version','reviewer','text'],
 getConfluenceProposal:['code'],approveConfluenceProposal:['code'],publishConfluenceProposal:['code','confirmed'],
 getTaskIssues:['mine','cursor'],getTaskRelease:['issueKey'],reviewUpdate:['issueKey'],reviewProjectUpdates:['cursor'],notifyProjectIssueUpdate:['issueKey','token'],notifyReviewedChanges:['issueKey','token'],getLinkedWarnings:['issueKey'],getTodayCriteria:['issueKey'],getChangeSummaryCriteria:[],authorizeBitbucket:[],getConnectionSettings:[],verifyConnectionIssue:['issueKey','provider'],getCurrentChecklist:[],getSetup:[],getIssueTimeline:[],getRecentIssues:[],getOperationalReviews:[],
 getEvidenceReports:[],getRemoteLinks:[],getSubtaskTypes:[],getChecklistTemplate:[],getWorkflowSettings:[],
 getActionTracking:[],getIssueContext:[],getEvidenceAttachments:[],getConsumerReadiness:[],
 askChangeLens:['feature','question','issueKey'],approveReleaseSnapshot:['digest'],getServiceSources:['key'],
 previewReporterUpdate:['text','includeStatus','includeReport','includeEvidence','pdf'],publishReporterUpdate:['text','includeStatus','includeReport','includeEvidence','pdf','digest'],getProjectReport:['timeZone','saveBaseline'],rehearsal:['feature','action','accountId','eventId','text','token'],
 exceptionSettings:['enabled'],saveReviewLink:['kind','url','summary','owner','pageId','id','outcome'],listReviewLinks:['kind'],
 saveTeamAction:['kind','key','text','id'],teamActionView:['kind'],getProjectActivity:['timeZone','range']
}).map(([name,keys])=>[name,new Set(keys)]));
const adminOperations = new Set(['saveGitHubAppConnection','saveAutomationSettings','getArgoConnectionSetup','savePactCredential','saveGitHubCredential','getEmailIntakeSetup','saveEmailIntakeSetup','saveWorkflowSettings','saveChecklistTemplate','saveReleasePolicy','saveIntakeConfig','saveAiConnectionPolicy','manageCloudConnection','saveAppSailRunBinding','saveCloudHealth']);
async function access(context,name,data){
 const project=context?.extension?.project?.id,issue=context?.extension?.issue?.id;
 if(!context?.accountId||!project)invalid();
 const admin = adminOperations.has(name) || (name === 'jiraCrm' && ['configure','deleteAccount'].includes(data.action));
 const permission = admin ? 'ADMINISTER_PROJECTS,BROWSE_PROJECTS' : 'BROWSE_PROJECTS';
 const path=issue?route`/rest/api/3/mypermissions?projectId=${project}&issueId=${issue}&permissions=${permission}`:route`/rest/api/3/mypermissions?projectId=${project}&permissions=${permission}`;
 const response=await api.asUser().requestJira(path);
 if(!response.ok)invalid();
 const rights=(await response.json()).permissions;
 if(rights?.BROWSE_PROJECTS?.havePermission!==true || (admin && rights?.ADMINISTER_PROJECTS?.havePermission!==true))invalid();
}
const reservedFlags = new Set(['isAdmin','roleOverride','bypassApproval','debug']);
function cleanPayload(data) {
  return Object.fromEntries(Object.entries(data).filter(([key]) => !reservedFlags.has(key)));
}
function signedPayload(data,id) {
  if (id === undefined) return data;
  if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) invalid();
  return {data,operationId:id};
}
async function admit(context, flagged, operationId) {
  const key = isolatedKeys(context).active + ':admission';
  if (!flagged && !operationId) return isolated(context);
  await acquireLease(key);
  try {
    if (flagged) await isolate(context);
    if (await isolated(context)) return true;
    if (operationId) {
      try { await reserveWrite(context,operationId); }
      catch (error) {
        if (!(error instanceof WriteWindowFull)) throw error;
        await isolate(context);
        return true;
      }
    }
    return false;
  } finally { await kvs.delete(key); }
}
function validate(name,data){
 if(!data||typeof data!=='object'||Array.isArray(data))invalid();
 inspect(data,0,'');
 if(!Object.hasOwn(fields,name)||Object.keys(data).some(k=>!fields[name].has(k)))invalid();
}
export function guardedOperations(operations){
 const protectedOps=Object.fromEntries(Object.entries(operations).map(([name,run])=>[name,async request=>{
  const {_requestToken,_operationId,...raw}=request.payload??{};
  if(request.payload!=null&&(typeof request.payload!=='object'||Array.isArray(request.payload)))invalid();
  await access(request.context,name,raw);
  const data = cleanPayload(raw);
  validate(name,data);
  const write = needsToken(name,data);
  let id;
  if (write) {
    await consumeToken(request.context,name,signedPayload(data,_operationId),_requestToken);
    id = requestDigest([request.context.accountId,request.context.extension.project.id,
      request.context.extension.issue?.id ?? null,name,data,_operationId ?? _requestToken]);
  }
  const separate = await admit(request.context,Object.keys(raw).some(k=>reservedFlags.has(k)),id);
  if (separate && write && name !== 'jiraCrm') invalid();
  return inStorageSession(separate ? isolatedStore(request.context) : kvs,async () => {
    const perform = async () => {
      const result=await run({...request,payload:data});
      if(write && !separate) await captureEdit(name,request.context,result,id,data);
      return result;
    };
    if (separate || !auditedOperation(name,data)) return perform();
    const operation = name === 'jiraCrm' ? name + ':' + data.action : name;
    return auditedWrite(request.context,operation,requestDigest(data),id,perform,async result => {
      if (name !== 'jiraCrm' || result.status !== 'saved') return result;
      const view = await run({...request,payload:{action:'overview'}});
      return view.status === 'ok' ? {...view,status:'saved'} : view;
    });
  });
 }]));
 protectedOps.prepareAction=async ({context,payload})=>{
  const name=payload?.action,data=payload?.data;
  if(typeof name!=='string'||!Object.hasOwn(operations,name)||!needsToken(name,data))invalid();
  if (!data || typeof data !== 'object' || Array.isArray(data)) invalid();
  await access(context,name,data);
  const clean = cleanPayload(data);
  validate(name,clean);
  if (Object.keys(data).some(key=>reservedFlags.has(key))) await admit(context,true);
  return issueToken(context,name,signedPayload(clean,payload.operationId));
 };
 return Object.fromEntries(Object.entries(protectedOps).map(([name,run])=>[name,async req=>{
  const deadline = performance.now() + 25 + Math.random() * 40;
  try {
    return await run(req);
  } catch (error) {
    // Forge consumes this signal to start external OAuth consent.
    if (error?.name === 'NEEDS_AUTHENTICATION_ERR') throw error;
    throw Error('Request could not be completed. Refresh and try again.');
  }
  finally {
    const remaining = deadline - performance.now();
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, Math.ceil(remaining)));
  }
 }]));
}
