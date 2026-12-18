import test from 'node:test';
import assert from 'node:assert/strict';
import { jiraBlockerSource, releaseBlockers } from '../src/rovo/release-blockers.js';

const issue = jiraBlockerSource({ key:'PROJ-1', self:'https://site.atlassian.net/rest/api/3/issue/1' });
test('release blockers link to the visible Jira issue and scoped Bitbucket pipeline evidence', () => {
  const run = 'https://bitbucket.org/owner/repo/pipelines/results/2';
  const result = releaseBlockers({
    provider:'bitbucket', status:'blocked', target:{}, ci:{status:'blocked', link:run, reasons:['CI step failed']},
    checks:{reasons:[{code:'check-pending',name:'QA'}]}, consumers:{status:'ready'}
  }, {status:'found',criteria:[]}, issue);
  assert.equal(result.releaseBlockers.find(row => row.area === 'CI').source, run);
  assert.equal(result.releaseBlockers.find(row => row.area === 'Checklist').source, issue);
  assert.equal(result.releaseBlockers.find(row => row.area === 'Approval').source, issue);
});
test('missing access and GitHub installation-only links are reported as coverage gaps', () => {
  const result = releaseBlockers({ provider:'github', ci:{ status:'unknown', link:'https://github.com/org/repo/actions/runs/2' } }, null, issue);
  assert.equal(result.releaseBlockers[0].source, issue);
  assert.ok(result.coverageGaps.some(text => text.includes('Direct CI source access')));
  assert.ok(result.coverageGaps.some(text => text.includes('Acceptance-criterion')));
  assert.deepEqual(releaseBlockers(null,null,null).releaseBlockers, []);
  assert.equal(releaseBlockers(null,null,null).releaseStatus, 'unavailable');
  assert.equal(jiraBlockerSource({ key:'PROJ-1', self:'https://name@site.atlassian.net/rest/api/3/issue/1' }), null);
});