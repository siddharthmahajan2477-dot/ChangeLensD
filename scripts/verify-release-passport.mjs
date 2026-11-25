import { readFile } from 'node:fs/promises';
import { checkDeploymentPassport } from '../src/release/signed-evidence.js';

try {
  const [, , passportFile, subjectFile] = process.argv;
  if (!passportFile || !subjectFile) throw new Error('Provide the passport file and the actual deployment subject JSON file.');
  const token = (await readFile(passportFile, 'utf8')).trim();
  const subject = JSON.parse(await readFile(subjectFile, 'utf8'));
  const result = checkDeploymentPassport(token, process.env.CL_PASSPORT_PUBLIC_KEY, subject);
  console.log(JSON.stringify({ status: 'verified', approval: result.approval, policy: result.policy, artifact: result.subject.artifact }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
