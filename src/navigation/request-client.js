import { needsToken } from './action-kind.js';

export function createRequestClient(call) {
  let requestEpoch = 0;
  const pending = new Map();
  function invalidate() { requestEpoch++; pending.clear(); }
  async function invoke(name, payload) {
    const epoch = requestEpoch;
    const check = () => {
      if (epoch !== requestEpoch) throw new DOMException('Context changed.', 'AbortError');
    };
    let data = payload;
    let fingerprint;
    if (needsToken(name, payload)) {
      const bytes = new TextEncoder().encode(JSON.stringify([name,payload ?? {}]));
      fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
      const operationId = pending.get(fingerprint) ?? crypto.randomUUID();
      pending.set(fingerprint, operationId);
      const token = await call('prepareAction', { action: name, data: payload ?? {}, operationId });
      check();
      data = { ...payload, _requestToken: token, _operationId: operationId };
    }
    const result = await call(name, data);
    check();
    if (fingerprint) pending.delete(fingerprint);
    return result;
  }
  return { invoke, invalidate };
}

const bridge = createRequestClient(async (name, data) => {
  const { invoke } = await import('@forge/bridge');
  return invoke(name, data);
});
globalThis.addEventListener?.('pagehide', bridge.invalidate);
export const invoke = bridge.invoke;
