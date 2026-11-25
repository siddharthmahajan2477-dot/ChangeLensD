import { readFile } from 'node:fs/promises';
import { argoOutcome } from '../src/release/argo-analysis.js';
import { signEvidence, validateOutcome } from '../src/release/signed-evidence.js';

try {
  const [, , analysisFile, correlationFile] = process.argv;
  if (!analysisFile || !correlationFile) throw new Error('Provide the AnalysisRun JSON and the release correlation JSON.');
  const run = JSON.parse(await readFile(analysisFile, 'utf8'));
  const correlation = JSON.parse(await readFile(correlationFile, 'utf8'));
  const result = validateOutcome(argoOutcome(run, correlation));
  console.log(signEvidence(result, process.env.CL_EVIDENCE_PRIVATE_KEY));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
