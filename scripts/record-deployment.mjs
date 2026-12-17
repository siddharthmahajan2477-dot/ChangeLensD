import { readFile } from 'node:fs/promises';
import { signDeploymentReceipt } from '../src/release/deployment-receipt.js';

try {
  const [passportFile, observationFile, flag, extra] = process.argv.slice(2);
  if (!passportFile || !observationFile || extra || (flag !== undefined && flag !== '--send')) {
    throw new Error('Usage: node scripts/record-deployment.mjs passport.txt deployment.json [--send]');
  }
  const [passport, json] = await Promise.all([readFile(passportFile, 'utf8'), readFile(observationFile, 'utf8')]);
  const observation = JSON.parse(json);
  const receipt = signDeploymentReceipt(observation, passport.trim(), {
    passportKey: process.env.CL_PASSPORT_PUBLIC_KEY,
    deploymentKey: process.env.CL_EVIDENCE_PRIVATE_KEY
  });
  if (flag === '--send') {
    const target = new URL(process.env.CL_DEPLOYMENT_OUTCOME_URL);
    if (target.protocol !== 'https:' || target.username || target.password || target.search || target.hash) {
      throw new Error('Configure the deployment outcome endpoint as an HTTPS URL without credentials, query or fragment.');
    }
    const response = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body: receipt,
      redirect: 'error',
      signal: AbortSignal.timeout(20000)
    });
    if (response.status !== 200) throw new Error('Jira did not accept the deployment receipt (HTTP ' + response.status + ').');
    console.log(JSON.stringify({ status: 'accepted', deploymentId: observation.deploymentId, eventId: observation.eventId }));
  } else {
    console.log(receipt);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
