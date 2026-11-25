import {validateChecklist} from '../evidence/readiness.js';
export function operationalTrends(pages){
 const days=new Map();
 for(const page of pages){
   let requestTime=null;
   for(const c of [...(page?.comments||[])].sort((a,b)=>Date.parse(a.created)-Date.parse(b.created))){
     const at=Date.parse(c.created);if(!Number.isFinite(at)||c.updated&&c.updated!==c.created)continue;
     const lines=(c.body?.content||[]).map(p=>(p.content||[]).map(x=>x.text||'').join(''));
     if(lines[0]==='[ChangeLens evidence request v1]'){requestTime=at;continue;}
     const index=lines.indexOf('[ChangeLens checklist state v2]');if(index<0)continue;
     let review;try{review=validateChecklist(JSON.parse(lines[index+1]));}catch{continue;}
     const date=new Date(at).toISOString().slice(0,10),day=days.get(date)||{date,reviews:0,blocked:0,unknown:0,freshnessConcerns:0,requestToReviewMinutes:[]};
     day.reviews++;if(review.result.status==='blocked')day.blocked++;if(review.result.status==='unknown')day.unknown++;
     if(review.result.reasons.some(r=>/stale|revision|environment|fresh|target/.test(r.code)))day.freshnessConcerns++;
     if(requestTime!==null){day.requestToReviewMinutes.push(Math.round((at-requestTime)/60000));requestTime=null;}days.set(date,day);
   }
 }
 return [...days.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
