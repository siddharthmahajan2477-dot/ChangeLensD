import { isDeepStrictEqual } from 'node:util';

export async function persistDeploymentOutcome(store, eventKey, proofKey, event, { acquireLease, recordRollback }) {
  const lock = proofKey + ':lease';
  await acquireLease(lock);
  try {
    const previous = await store.get(eventKey);
    if (previous) return isDeepStrictEqual(previous, event);

    if (event.state === 'failed') {
      await store.set(eventKey, event, { keyPolicy: 'FAIL_IF_EXISTS' });
      return true;
    }

    const proof = await store.get(proofKey);
    if (event.state === 'rolled-back') {
      if (!proof || proof.startedAt !== event.startedAt || Date.parse(event.at) < Date.parse(proof.deployedAt)) return false;
      await recordRollback(eventKey, event);
      return true;
    }

    const next = { subject: event.subject, approved: event.approval, startedAt: event.startedAt, deployedAt: event.at };
    if (proof && !isDeepStrictEqual(proof, next)) return false;

    // Publish the proof and receipt together so a rejected event cannot establish a deployment.
    await store.transact().set(proofKey, next).set(eventKey, event).execute();
    return true;
  } finally {
    await store.delete(lock);
  }
}
