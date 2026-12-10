import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, createHash } from 'node:crypto';
import { verifyEvidence, publicKeyForPrivate } from '../src/release/signed-evidence.js';

test('incident gate signs each assessed run and blocks regression and inconclusive controls', () => {
  const dir = mkdtempSync(join(tmpdir(), 'changelens-gate-test-'));
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], {encoding:'utf8'}).trim();
  try {
    git('init', '-q');
    const version = count => {
      writeFileSync(join(dir, 'charges'), count);
      git('add', 'charges');
      git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','checkout observation');
      return git('rev-parse','HEAD');
    };
    const bad = version('2'), fixed = version('1'), broken = version('error');
    const check = join(dir,'check.cjs');
    const driver = "const count=require('node:fs').readFileSync('charges','utf8'); process.exit(count==='2'?42:count==='1'?0:1);";
    writeFileSync(check, driver);
    const key = generateKeyPairSync('ed25519').privateKey.export({format:'der',type:'pkcs8'}).toString('base64url');
    const config = {feature:'Replay a resolved incident', reference:'checkout retry', repository:dir, check,
      reviewedSuiteSha256:createHash('sha256').update(driver).digest('hex')};
    for (const [candidate, expectedCode, expectedResult] of [[fixed,0,'pass'],[bad,2,'fail'],[broken,2,'untested']]) {
      const input=join(dir,'config.json'), output=join(dir,'report.cl1');
      writeFileSync(input,JSON.stringify({...config,versions:{bad,fixed,candidate}}));
      const run=spawnSync(process.execPath,['scripts/run-rehearsal.mjs',input,output,'--incident-gate'],{env:{...process.env,CL_REHEARSAL_SIGNING_KEY:key},encoding:'utf8'});
      assert.equal(run.status,expectedCode,run.stderr);
      const report=verifyEvidence(readFileSync(output,'utf8').trim(),publicKeyForPrivate(key));
      assert.equal(report.steps[2].result,expectedResult);
      assert.equal(report.steps[2].commits[0],candidate);
    }
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});
