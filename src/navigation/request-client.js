import { needsToken } from './action-kind.js';

export function createRequestClient(call) {
  let requestEpoch = 0;
  function invalidate() { requestEpoch++; }
  async function invoke(name, payload) {
    const epoch = requestEpoch;
    const check = () => {
      if (epoch !== requestEpoch) throw new DOMException('Context changed.', 'AbortError');
    };
    let data = payload;
    if (needsToken(name, payload)) {
      const token = await call('prepareAction', { action: name, data: payload ?? {} });
      check();
      data = { ...payload, _requestToken: token };
    }
    const result = await call(name, data);
    check();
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
