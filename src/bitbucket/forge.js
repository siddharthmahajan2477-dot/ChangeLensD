import api from '@forge/api';
import { bitbucketTarget, readBitbucket } from './read.js';

export async function getBitbucketContext({ context, payload }) {
  if (!context?.accountId || !context.extension?.issue?.key) {
    return { status: 'unavailable', message: 'Open ChangeLens from a Jira issue.' };
  }
  if (process.env.CL_BITBUCKET_ENABLED !== 'true') {
    return { status: 'unavailable', message: 'Bitbucket Cloud OAuth has not been configured for this app.' };
  }
  let target;
  try { target = bitbucketTarget(payload); }
  catch (error) { return { status: 'invalid', message: error.message }; }
  const account = api.asUser().withProvider('changelens-bitbucket', 'bitbucket-cloud-api');
  if (!(await account.hasCredentials())) await account.requestCredentials();
  return readBitbucket(target, path => account.fetch(path, {
    method: 'GET', redirect: 'error', headers: { Accept: 'application/json' }
  }));
}
