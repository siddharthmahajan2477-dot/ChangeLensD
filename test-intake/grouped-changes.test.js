import test from 'node:test';
import assert from 'node:assert/strict';
import {groupedChanges} from '../src/navigation/grouped-changes.js';
test('preview combines repeated edits, excludes reverted changes and other actors',()=>{
  const change=(id,from,to,accountId='a')=>({id,author:{accountId},items:[{field:'Summary',fromString:from,toString:to}]});
  const history=[change('10','old','first'),change('11','first','final'),change('12','final','other','b')];
  assert.deepEqual(groupedChanges(history,'a','0'),[{field:'Summary',from:'old',to:'final'}]);
  assert.deepEqual(groupedChanges(history,'a','11'),[]);
  assert.deepEqual(groupedChanges([...history,change('13','final','old')],'a','0'),[]);
});
