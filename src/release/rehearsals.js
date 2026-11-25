export const rehearsals = {
  'Test two changes together': {id:'pair', stages:['base','A','B','A+B'], guide:'Compare a common baseline, each change alone, and the merged changes with one CI check.'},
  'Replay a resolved incident': {id:'incident', stages:['known bad','fixed','candidate'], guide:'Replay a sanitized regression check against the known-bad, fixed and candidate builds.'},
  'Rehearse rollout and rollback': {id:'rollout', stages:['baseline','A first','then B','rollback B','baseline reset','B first','then A','rollback A'], guide:'Compare both service rollout orders and their rollback steps with the same customer journey.'},
  'Rehearse a customer promise': {id:'promise', stages:['before','during rollout','after fix'], guide:'Compare a documented customer commitment against a repeatable check before, during and after a rollout.'}
};
export const followupName='Customer promise follow-up and outcome';
export function assessRun(name, record){
 const spec=rehearsals[name];
 if(!spec||record?.kind!=='rehearsal' ||record.type!==spec.id||!Array.isArray(record.steps)||record.steps.length!==spec.stages.length)throw Error('The report does not match this rehearsal.');
 if(!/^[a-f0-9]{64}$/.test(record.suite)||typeof record.reference!=='string'||!record.reference.trim()||record.reference.length>400)throw Error('Missing check identity or source reference.');
 record.steps.forEach((s,i)=>{
  if(s.artifact!=null&&!/^sha256:[a-f0-9]{64}$/.test(s.artifact))throw Error('Invalid artifact digest.');
  if(s.stage!==spec.stages[i]||!['pass','fail','untested','conflict'].includes(s.result)||!Array.isArray(s.commits)||s.commits.length!==(spec.id==='rollout'?2:1)||s.commits.some(x=>!/^[a-f0-9]{40}$/.test(x)))throw Error('Invalid stage evidence.');
 });
 const results=record.steps.map(s=>s.result);
 if(results.includes('conflict'))return 'Merge conflict';
 if(results.includes('untested'))return 'Inconclusive';
 if(spec.id==='incident'){
   if(results[0]!=='fail'||results[1]!=='pass')return 'Controls inconclusive';
   return results[2]==='pass'?'Candidate passed regression check':'Regression reproduced on candidate';
 }
 if(spec.id==='pair'&&results.slice(0,3).every(s=>s==='pass')&&results[3]==='fail')return 'Combined change failed';
 return results.includes('fail')?'Check failed':'All recorded stages passed';
}
