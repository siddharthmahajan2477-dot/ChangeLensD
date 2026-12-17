import test from 'node:test';
import assert from 'node:assert/strict';
import {reportLines,wordReport} from '../src/navigation/report-download.js';
test('issue export carries actual verdict and creates a Word archive',async()=>{
  const lines=reportLines('Issue report',{criteria:[{name:'Café',verdict:'No test linked'}],commit:null});
  assert.ok(lines.includes('name: Café'));
  assert.ok(lines.includes('verdict: No test linked'));
  assert.ok(lines.includes('commit: Unavailable'));
  const bytes=new Uint8Array(await (await wordReport(lines)).arrayBuffer());
  assert.deepEqual([...bytes.slice(0,2)],[80,75]);
});
