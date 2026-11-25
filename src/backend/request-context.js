import {auditedOperation, journal, requestDigest} from './review-journal.js';
import {isolate, isolated, isolatedStore} from './isolated-storage.js';
import {reserveWrite, WriteWindowFull} from './write-window.js';
import api,{route} from '@forge/api';
import {needsToken} from '../navigation/action-kind.js';
import {issueToken,consumeToken,withPreparedVersion} from './action-context.js';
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
 saveReleaseTarget:['commit','runId','stepId','buildAttestation','artifact'],
 saveReleasePolicy:['workspace','repository','repoUuid','branch','environment','selector','stepName','configSource','minTests','maxAgeHours','requireConsumerReview','passportEnabled','buildKey','deploymentKey','rolloutKey','pactMode','pactEnvironment'],
 saveWorkflowSettings:['rules','approvers'],saveChecklistTemplate:['checks'],saveIntakeConfig:['enabled','scope','issueTypeIds'],
 setSelfReminderPreferences:['enabled','timeZone','windowDays','escalationRecipient'],retryRateLimitedReminder:['id'],
 requestReviewEvidence:['checks','context'],getBitbucketContext:['kind','workspace','repository','number','commit'],
 issueReleasePassport:['digest'],lookupReportedIssue:['issueKey'],getConfluencePage:['pageId'],
 getGraphPullRequests:[],acknowledgeOwnership:[],getOwnerAcknowledgement:[],getIntakeReceipt:[],getIntakeConfig:[],
 getReminderHistory:[],getSelfReminderPreferences:[],getReleasePolicy:[],checkReleaseConnection:[],
 getReleaseReadiness:[],getReleaseOutcomes:[],explainRelease:[],getIssueDuplicateReview:[],getEmailRecovery:[],
 getOperationalTrends:[],emailThreadStatus:[],exportReleaseApprovals:[],
 getDiagramActivity:['issueKey'],saveDiagramSticky:['target','content','issueKey'],
 getSubtaskFields:['issueType'],getFields:['issueType'],searchAssignees:['query'],
 findPossibleDuplicates:['summary'],escalateOverdueIssue:['recipient','confirmed'],
 setConsumerMapping:['key','state','pacticipant'],recordOperationalReview:['kind','state','reference','owner','reason','due','evidence'],
 createPrivateNote:['recipient','envelope','hours'],openPrivateNote:['code','verifier'],
 revokePrivateNote:['code'],getPrivateNoteHistory:['code'],saveConfluenceProposal:['pageId','version','reviewer','text'],
 getConfluenceProposal:['code'],approveConfluenceProposal:['code'],publishConfluenceProposal:['code','confirmed'],
 getCurrentChecklist:[],getSetup:[],getIssueTimeline:[],getRecentIssues:[],getOperationalReviews:[],
 getEvidenceReports:[],getRemoteLinks:[],getSubtaskTypes:[],getChecklistTemplate:[],getWorkflowSettings:[],
 getActionTracking:[],getIssueContext:[],getEvidenceAttachments:[],getConsumerReadiness:[],
 askChangeLens:['feature','question'],approveReleaseSnapshot:['digest'],getServiceSources:['key'],
 publishReporterUpdate:['text'],getProjectReport:['timeZone','saveBaseline'],rehearsal:['feature','action','accountId','eventId','text','token'],
 exceptionSettings:['enabled'],saveReviewLink:['kind','url','summary','owner','pageId','id','outcome'],listReviewLinks:['kind'],
 saveTeamAction:['kind','key','text','id'],teamActionView:['kind'],getProjectActivity:['timeZone']
}).map(([name,keys])=>[name,new Set(keys)]));
const adminOperations = new Set(['saveWorkflowSettings','saveChecklistTemplate','saveReleasePolicy','saveIntakeConfig']);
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
async function screen(context, name, data) {
  await access(context,name,data);
  if (!Object.keys(data).some(key => reservedFlags.has(key))) return data;
  await isolate(context);
  return Object.fromEntries(Object.entries(data).filter(([key]) => !reservedFlags.has(key)));
}
function validate(name,data){
 if(!data||typeof data!=='object'||Array.isArray(data))invalid();
 inspect(data,0,'');
 if(!Object.hasOwn(fields,name)||Object.keys(data).some(k=>!fields[name].has(k)))invalid();
}
export function guardedOperations(operations){
 const protectedOps=Object.fromEntries(Object.entries(operations).map(([name,run])=>[name,async request=>{
  const {_requestToken,...raw}=request.payload??{};
  if(request.payload!=null&&(typeof request.payload!=='object'||Array.isArray(request.payload)))invalid();
  const data = await screen(request.context,name,raw);
  validate(name,data);
  let separate = await isolated(request.context);
  if(needsToken(name,data)){
    await consumeToken(request.context,name,data,_requestToken);
    if (!separate) {
      try { await reserveWrite(request.context); }
      catch (error) {
        if (!(error instanceof WriteWindowFull)) throw error;
        await isolate(request.context);
        separate = true;
      }
    }
  }
  if (separate) {
    if (name === 'jiraCrm') return run({...request,payload:data}, isolatedStore(request.context));
    if (needsToken(name,data)) invalid();
  }
  const perform = async () => {
    if (!auditedOperation(name,data)) return run({...request,payload:data});
    const hash = requestDigest(data);
    const operation = name === 'jiraCrm' ? name + ':' + data.action : name;
    await journal(request.context, operation, 'requested', hash);
    const result = await run({...request,payload:data});
    await journal(request.context, operation, result?.status ?? 'returned', hash);
    return result;
  };
  return needsToken(name,data) ? withPreparedVersion(request.context,name,_requestToken,perform) : perform();
 }]));
 protectedOps.prepareAction=async ({context,payload})=>{
  const name=payload?.action,data=payload?.data;
  if(typeof name!=='string'||!Object.hasOwn(operations,name)||!needsToken(name,data))invalid();
  if (!data || typeof data !== 'object' || Array.isArray(data)) invalid();
  const clean = await screen(context,name,data);
  validate(name,clean);return issueToken(context,name,clean);
 };
 return Object.fromEntries(Object.entries(protectedOps).map(([name,run])=>[name,async req=>{
  const deadline = performance.now() + 25 + Math.random() * 40;
  try{return await run(req);}catch{throw Error('Request could not be completed. Refresh and try again.');}
  finally {
    const remaining = deadline - performance.now();
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, Math.ceil(remaining)));
  }
 }]));
}
