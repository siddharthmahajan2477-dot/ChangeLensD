import { readFile } from 'node:fs/promises';
import { validateRecoveryReceipt } from '../src/release/recovery-receipt.js';
import { signEvidence } from '../src/release/signed-evidence.js';

try {
  const [file, flag, extra] = process.argv.slice(2);
  if (!file || extra || (flag !== undefined && flag !== '--send')) throw Error('Usage: node scripts/record-recovery.mjs receipt.json [--send]');
  const event = validateRecoveryReceipt(JSON.parse(await readFile(file,'utf8')));
  const token = signEvidence(event,process.env.CL_RECOVERY_PRIVATE_KEY);
  if (flag === '--send') {
    const endpoint = new URL(process.env.CL_RECOVERY_OUTCOME_URL);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw Error('Configure a safe HTTPS recovery endpoint.');
    const response = await fetch(endpoint,{method:'POST', body:token, redirect:'error',
      headers:{'Content-Type':'text/plain; charset=utf-8'}, signal:AbortSignal.timeout(20000)});
    if (response.status !== 200) throw Error('Recovery receipt rejected (HTTP ' + response.status + ').');
    console.log(JSON.stringify({status:'accepted',eventId:event.eventId}));
  } else console.log(token);
} catch(error) {
  console.error(error.message);
  process.exitCode = 1;
}
