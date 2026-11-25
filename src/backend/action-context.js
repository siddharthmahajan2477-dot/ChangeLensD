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
export async function issueToken(context,action,data){
 const id=randomBytes(20).toString('hex'),expires=Date.now()+45000;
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
