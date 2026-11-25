import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast, deployedBuild, reviewTools} from '../src/navigation/review-tools.js';
import {operationalTrends} from '../src/dashboard/operational-trends.js';

const ci={completedAt:'2026-11-24T12:00:00Z'};
test('deployment forecast uses the public release age and handles the expiry boundary',()=>{
 const release={ci,maxAgeHours:2,passportEnabled:true};
 assert.equal(forecast(release,'2026-11-24T13:59:59Z')[0][2],'Within age limit');
 const forecastAtExpiry=forecast(release,'2026-11-24T14:00:00Z');
 assert.match(forecastAtExpiry[0][2],/Expires/);
 assert.equal(forecastAtExpiry[1][2],'Unknown');
 assert.equal(forecast({ci,maxAgeHours:null},ci.completedAt)[0][2],'Unknown');
 assert.throws(()=>forecast(release,'invalid'));
});
test('signed deployment comparison isolates environments and preserves rollback and unavailable approval',()=>{
 const r={approval:true,artifact:{subject:{environment:'prod',artifact:'sha256:1'}}};
 const deployment=(environment,artifact,state)=>({kind:'deployment',subject:{environment,artifact},state});
 const events={rows:[deployment('prod','sha256:1','deployed'),deployment('prod','sha256:2','deployed'),deployment('prod','sha256:2','rolled-back'),deployment('stage','sha256:1','deployed')]};
 assert.deepEqual(deployedBuild(r,events,'prod').map(row=>row[4]),['Match','Mismatch','Rollback recorded']);
 assert.equal(deployedBuild(r,events,'stage')[0][4],'Unknown');
});
test('analytics pairs an actual request with the next structured review on the same issue',()=>{
 const comment=(created,...lines)=>({created,body:{content:lines.map(text=>({content:[{text}]}))}});
 const request=comment('2026-11-24T12:00:00Z','[ChangeLens evidence request v1]');
 const review=comment('2026-11-24T12:15:00Z','[ChangeLens checklist state v2]',JSON.stringify({checks:[{name:'CI',status:'fail',reference:'run'}]}));
 const [day]=operationalTrends([{comments:[review,request]}]);
 assert.equal(day.blocked,1);assert.deepEqual(day.requestToReviewMinutes,[15]);
 assert.deepEqual(operationalTrends([{comments:[request]},{comments:[review]}])[0].requestToReviewMinutes,[]);
});
test('thirteen workflow entry points exclude the later LLM and experiments',()=>{
 assert.equal(Object.keys(reviewTools).length,13);assert.ok(!Object.keys(reviewTools).some(k=>k.includes('LLM')));
});
