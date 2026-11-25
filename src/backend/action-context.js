import {createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {kvs} from '@forge/kvs';

const secretKey='cl-request-signing-v1';
async function secret(){
 const current=await kvs.get(secretKey);
 if(current)return current;
 const candidate=randomBytes(32).toString('hex');
 try{await kvs.set(secretKey,candidate,{keyPolicy:'FAIL_IF_EXISTS'});return candidate;}
 catch{const winner=await kvs.get(secretKey);if(winner)return winner;throw Error('Request unavailable.');}
}
async function signature(context,action,data,id,expires){
 const digest=createHash('sha256').update(JSON.stringify(data)).digest('hex');
 const subject=[context.accountId,context.extension.project.id,context.extension.issue?.id??null,action,digest,id,expires];
 return createHmac('sha256',await secret()).update(JSON.stringify(subject)).digest();
}
const initialVersion = '0000000000000000';
const versionTtl = {unit:'MINUTES',value:10};
function versionKey(context, action) {
 const project = context.extension.project.id;
 const issue = context.extension.issue?.id ?? '';
 return 'cl-write-version:' + createHash('sha256').update(JSON.stringify([project,issue,action])).digest('hex');
}

// Compare and claim under one KVS lease. Keep it until the handler settles.
export async function withPreparedVersion(context, action, token, run) {
 const key = versionKey(context, action);
 const lock = key + ':lease';
 const expected = token.slice(24,40);
 await kvs.set(lock, true, {keyPolicy:'FAIL_IF_EXISTS', ttl:versionTtl});
 try {
   const current = await kvs.get(key) ?? initialVersion;
   if (expected !== current) throw Error('Request changed.');
   await kvs.set(key, randomBytes(8).toString('hex'), {ttl:versionTtl});
   return await run();
 } finally {
   await kvs.delete(lock);
 }
}
export async function issueToken(context,action,data){
 const version = await kvs.get(versionKey(context,action)) ?? initialVersion;
 const id=randomBytes(12).toString('hex') + version,expires=Date.now()+45000;
 return [id,expires,(await signature(context,action,data,id,expires)).toString('hex')].join('.');
}
export async function consumeToken(context,action,data,token){
 if(typeof token!=='string'||!/^([a-f0-9]{40})\.(\d{13})\.([a-f0-9]{64})$/.test(token))throw Error('Invalid request.');
 const [id,time,mac]=token.split('.'),expires=Number(time);
 const expected=await signature(context,action,data,id,expires),received=Buffer.from(mac,'hex');
 if(expires<=Date.now()||expires>Date.now()+45000||received.length!==expected.length||!timingSafeEqual(received,expected))throw Error('Invalid request.');
 await kvs.set('cl-request-used:'+id,true,{keyPolicy:'FAIL_IF_EXISTS',ttl:{unit:'MINUTES',value:2}});
 if(expires<=Date.now())throw Error('Invalid request.');
}
