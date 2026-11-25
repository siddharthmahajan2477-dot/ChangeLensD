import { readFile } from 'node:fs/promises';
import { signEvidence, validateOutcome, validateSubject } from '../src/release/signed-evidence.js';

try {
  if (!process.argv[2]) throw new Error('Provide an evidence JSON file.');
  const statement = JSON.parse(await readFile(process.argv[2], 'utf8'));
  if (!['build', 'deployment', 'rollout'].includes(statement.kind)) throw new Error('Choose build, deployment or rollout evidence.');
  if (statement.kind === 'build') validateSubject(statement.subject);
  else validateOutcome(statement);
  console.log(signEvidence(statement, process.env.CL_EVIDENCE_PRIVATE_KEY));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
