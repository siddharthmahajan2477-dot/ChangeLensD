import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateAiPolicy, jiraCommentBody, aiActivityRow, commentDraft } from '../src/rovo/ai-action-core.js';
import { aiReportSnapshot, aiActivitySeries } from '../src/navigation/ai-activity.js';
import { reportLines } from '../src/navigation/report-download.js';
import { reportPresentation } from '../src/navigation/report-presentation.js';
import { needsToken } from '../src/navigation/action-kind.js';

test('AI policy permits automatic context reads but keeps Jira posts behind an explicit confirmation', async () => {
  assert.deepEqual(validateAiPolicy({read:'automatic',comment:'approval'}),{read:'automatic',comment:'approval'});
  assert.throws(()=>validateAiPolicy({read:'automatic',comment:'automatic'}));
  assert.equal(needsToken('approveAiComment'),true);
  assert.equal(needsToken('saveAiConnectionPolicy'),true);
  const manifest=await readFile(new URL('../manifest.yml',import.meta.url),'utf8');
  assert.match(manifest,/tools:\s+- changelens-read-issue\s+- changelens-draft-comment\s+- changelens-comment-status/);
  assert.doesNotMatch(manifest,/tools:[\s\S]*?approveAiComment/);
});

test('Jira comments submit exact plain text and bind the immutable draft ID', () => {
  const id='a'.repeat(64);
  const payload=jiraCommentBody('Line one\r\n\r\nLine <two>',id);
  assert.equal(payload.body.content[2].content[0].text,'Line <two>');
  assert.deepEqual(payload.body.content[1],{type:'paragraph',content:[]});
  assert.equal(payload.properties[0].value.id,id);
  assert.throws(()=>commentDraft(''));
  assert.throws(()=>commentDraft('a'.repeat(2701)));
  assert.throws(()=>commentDraft('hidden\0value'));
});

test('AI reporting counts confirmed Jira writes and drops drafts, prompts and credentials', () => {
  const stamp='2026-12-15T12:00:00Z';
  const row={source:'External MCP',issueKey:'CLTEST-7',createdAt:stamp,updatedAt:stamp,draft:'draft-secret'};
  const data={issueKey:'CLTEST-7',checkedAt:stamp,partial:true,rows:[
    {...row,id:'1',status:'awaiting approval'},
    {...row,id:'2',status:'posted',commentId:'88',link:'https://example.atlassian.net/browse/CLTEST-7?focusedCommentId=88'},
    {...row,id:'3',status:'posting unconfirmed'},
    {...row,id:'4',status:'posted'}
  ]};
  const report=aiReportSnapshot(data);
  assert.deepEqual(report['Action counts'],{drafted:4,awaitingApproval:1,completed:1,failed:0,unconfirmed:2,expired:0});
  assert.equal(aiActivitySeries(data,'week').days.at(-1).count,1);
  assert.equal(aiActivitySeries(data,'week').days[0].count,null);
  assert.equal(aiActivityRow({...row,status:'failed',link:'invalid'}).link,undefined);
  const lines=reportLines('AI report',{report,rawPrompt:'prompt-secret',connection:{clientSecret:'provider-secret'}});
  assert.doesNotMatch(lines.join('\n'),/draft-secret|prompt-secret|provider-secret/);
  for(const kind of ['ai','cloud','workspace']) {
    const style=reportPresentation(kind);
    assert.ok(style.logoUrl && style.footer && style.notice.length>1);
  }
});

test('shared PDF rendering draws branded data, Assistant Review and a final scope notice', async () => {
  const { pdfReport } = await import('../src/navigation/report-download.js');
  const { PDFDocument } = await import('pdf-lib');
  const { reportPresentation } = await import('../src/navigation/report-presentation.js');
  const logo = await readFile(new URL('../static/changelens-logo.png',import.meta.url));
  const pages = [];
  let logos = 0;
  const context = {
    drawImage(){logos++;}, fillRect(){}, fillText(){},
    measureText(text){return {width:[...text].length*10};}
  };
  globalThis.document = {createElement:()=>({getContext:()=>context,toDataURL:()=> 'data:image/png;base64,'+logo.toString('base64')})};
  globalThis.Image = class { naturalWidth=64; naturalHeight=64; async decode(){} };
  try {
    const blob=await pdfReport(['Workspace','Current evidence'],(_,text)=>pages.push(text),
      reportPresentation('workspace',{review:['Assistant Review','Review the linked evidence.']}));
    const doc=await PDFDocument.load(await blob.arrayBuffer());
    assert.equal(doc.getPageCount(),3);
    assert.equal(logos,1);
    assert.ok(pages.every((page,index)=>page.includes('ChangeLens · Page '+(index+1)+' of 3')));
    assert.ok(pages[1].includes('Assistant Review'));
    assert.ok(pages[2].includes('Report scope and responsibility'));
  } finally {
    delete globalThis.document;
    delete globalThis.Image;
  }
});
