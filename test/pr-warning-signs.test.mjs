import test from 'node:test';
import assert from 'node:assert/strict';
import {scanDiff,criterionWarning} from '../src/bitbucket/pr-warnings.js';

const edit = (path, line) => ['diff --git a/'+path+' b/'+path,'@@ -0,0 +1 @@','+'+line,''].join('\n');
test('deleted and renamed-away test paths are reported',()=>{
  const deleted=scanDiff('diff --git a/src/cart.test.ts b/src/cart.test.ts\ndeleted file mode 100644\n');
  assert.equal(deleted.warnings[0].path,'src/cart.test.ts');
  assert.match(scanDiff('diff --git a/foo.spec.js b/example.js\nsimilarity index 100%\nrename from foo.spec.js\nrename to example.js\n').warnings[0].reason,/renamed/);
});
test('only added markers in test files are reported',()=>{
  for(const marker of ['test.skip','it.only','xit','xdescribe','it.todo'])assert.equal(scanDiff(edit('foo.spec.ts',marker+'()')).warnings[0].label,'Warning sign');
  assert.deepEqual(scanDiff(edit('foo.ts','it.skip()')).warnings,[]);
  assert.deepEqual(scanDiff('diff --git a/foo.test.ts b/foo.test.ts\n@@ -1 +1 @@\n-it.skip()\n+it()\n').warnings,[]);
});
test('co-edit requires a matching source path',()=>{
  const result=scanDiff(edit('src/__tests__/cart.spec.ts','it()')+edit('src/cart.ts','export {}'));
  assert.match(result.warnings[0].reason,/src\/cart.ts/);
  assert.deepEqual(scanDiff(edit('other/cart.ts','export {}')+edit('src/cart.spec.ts','it()')).warnings,[]);
});
test('missing criterion test is independent of PR findings',()=>{
  assert.equal(criterionWarning('No test linked').label,'Warning sign');
  assert.equal(criterionWarning('Inconclusive'),null);
});
test('missing, unreadable and partial patches stay unavailable',()=>{
  for(const body of [null,'<html>',edit('a.ts','a').replace('+1 @@','+1,2 @@')])assert.equal(scanDiff(body).status,'Diff unavailable');
});
test('empty successful diff and ordinary source edit return no findings',()=>{
  for(const body of ['',edit('test-helper.ts','export {}')])assert.deepEqual(scanDiff(body),{status:'checked',warnings:[]});
});

