import { randomInt } from 'node:crypto';
import { kvs } from '@forge/kvs';

export async function acquireLease(key) {
  const deadline = Date.now() + 8000;
  let delay = 20;
  for (;;) {
    try {
      await kvs.set(key, true, {keyPolicy:'FAIL_IF_EXISTS', ttl:{unit:'MINUTES',value:10}});
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await new Promise(resolve => setTimeout(resolve, randomInt(delay, delay * 2)));
      delay = Math.min(delay * 2, 200);
    }
  }
}
