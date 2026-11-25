import test from 'node:test';
import assert from 'node:assert/strict';
import { mapFeatures, mapParts, stickyFeature } from '../src/navigation/diagram-catalog.js';
import { categories } from '../src/navigation/catalog.js';
import { readStickies, stickyBody } from '../src/navigation/shared-sticky.js';
test('expanded map preserves the complete catalog, actions and the separate CRM branch',()=>{
  assert.equal(mapParts.length,9);
  assert.equal(mapFeatures.size,68);
  for(const category of categories)for(const feature of category.features){
    assert.equal(mapFeatures.get(feature.name).part.id,category.id);
    assert.equal(mapFeatures.get(feature.name).details,feature.details);
  }
  assert.equal(mapFeatures.get('Optional CRM').part.id,'crm');
  assert.equal(mapFeatures.get('Forge LLM release brief').status,'Available');
  assert.equal(mapFeatures.get(stickyFeature).status,'Available');
});
test('shared note retains its target, source attribution and multiline text',()=>{
  const {body}=stickyBody('Consumer Readiness','Line one\n\n<sample>');
  const comments=[{id:'11',created:'2026-11-24',author:{displayName:'Tester'},body},{id:'12',body:{content:[]}}];
  assert.deepEqual(readStickies({comments}),[{id:'11',target:'Consumer Readiness',content:'Line one\n\n<sample>',created:'2026-11-24',author:'Tester'}]);
});
test('notes accept parts and reject unknown references, blank and oversized inputs',()=>{
  assert.ok(stickyBody(mapParts[0].title,'Check the change'));
  for(const [target,content] of [['Unknown','Hello'],[stickyFeature,' '],[stickyFeature,'a'.repeat(1201)]])assert.throws(()=>stickyBody(target,content));
});
