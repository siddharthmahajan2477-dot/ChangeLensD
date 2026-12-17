import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cloudReviewAction,cloudFailureAction} from '../src/navigation/home-next-action.js';

test('Cloud chooses a single next action from actual environment and access state',()=>{
  assert.equal(cloudReviewAction({environments:[]}).label,'Connect Cloud');
  assert.equal(cloudReviewAction({environments:['staging']}).kind,'choose');
  assert.equal(cloudReviewAction({environments:['staging'],environment:'staging'}).label,'Verify deployment');
  assert.equal(cloudReviewAction({environments:['staging'],environment:'staging',live:{accessDenied:true}}).label,'Update credentials');
});

test('Cloud failure buttons distinguish credentials, endpoint, approval and retry',()=>{
  assert.equal(cloudFailureAction({action:'test'},'access-denied'),'Update credentials');
  assert.equal(cloudFailureAction({action:'save',config:{}},'invalid-endpoint'),'Edit API endpoint');
  assert.equal(cloudFailureAction({action:'save',config:{}},'hosting-approval'),'Request domain approval');
  assert.equal(cloudFailureAction({action:'save',config:{}},'check-required'),'Edit workload details');
  assert.equal(cloudFailureAction({action:'test'},'check-required'),'Retest connection');
  assert.equal(cloudFailureAction({action:'disconnect'}),'Reload saved connections');
});
