// Run from the repository root. Optional argument: JSON array of observed live checks.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
const items=['Development deployment and test installation','Today criterion verdict and next action','Graph-linked PR lookup','PR scan with skipped-test and clean controls','Rovo answer matches the stored verdict','External read-only MCP answer matches the stored verdict','Installation link used by second account','Jira-only fresh-user walkthrough','Regression blocks deployment and Jira shows why','Release Passport accepts A and rejects B'];
const records=process.argv[2]?JSON.parse(readFileSync(process.argv[2],'utf8')):[];
const rows=items.map((name,index)=>{
  const key=String.fromCharCode(97+index);
  const record=records.find(row=>row.item===key);
  if(!record)return '| '+key+'. '+name+' | Not tried | — |';
  if(!['Verified live','Failed'].includes(record.status)||!record.evidence||!existsSync(record.evidence)||!readFileSync(record.evidence).length)throw Error('Missing raw evidence for '+key);
  return '| '+key+'. '+name+' | '+record.status+' | '+record.evidence.replaceAll('|','%7C')+' |';
});
writeFileSync('LIVE_VERIFICATION.md',['# ChangeLens live verification','','Generated from the supplied live evidence index. Local unit tests are tracked separately.','','| Check | Status | Raw evidence |','|---|---|---|',...rows,''].join('\n'));

// Regenerate submission claims from the live table. Include counts only from a successful run.
const table=readFileSync('LIVE_VERIFICATION.md','utf8').split('\n').filter(line=>/^\| [a-j]\./.test(line));
const names=lines=>lines.map(line=>'- '+line.split('|')[1].trim()).join('\n');
const verified=table.filter(line=>line.includes('| Verified live |'));
const outstanding=table.filter(line=>!line.includes('| Verified live |'));
let counts='Automated test count unavailable.';
if(process.argv[3]){
  const log=readFileSync(process.argv[3],'utf8');
  const count=log.match(/(?:^|\n)[^\n]*?tests (\d+)\s*$/m)?.[1];
  if(count && new RegExp('pass '+count+'\\s*$','m').test(log) && /fail 0\s*$/m.test(log)) counts=count+' automated tests passed locally.';
}
const {taskGroups}=await import('../src/navigation/task-groups.js');
const features=new Set(taskGroups.flatMap(group=>group.features));
writeFileSync('SUBMISSION_FACTS.md',['# Submission facts','', '## Verified live','',names(verified)||'No current-build claims have live evidence yet.','','## Local scope','',features.size+' catalog capabilities in '+taskGroups.length+' workflow groups. '+counts,'Scanner checks up to three visible linked Bitbucket PRs. JS/TS filename conventions and added marker text are heuristics. Unsupported or incomplete diffs are unavailable. No scanner finding establishes correctness or deployment.','','## Do not claim without live evidence','',names(outstanding),'','Rovo, MCP and Teamwork Graph bonus claims each require their corresponding verified live result.',''].join('\n'));
