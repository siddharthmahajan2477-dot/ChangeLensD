import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaymentService, listenLocally, closeService } from '../src/payment-service.mjs';
import { requestDemoPayment } from '../src/consumer.mjs';

async function withService(version, fn) {
  const server = createPaymentService({ apiVersion: version });
  const baseUrl = await listenLocally(server);
  try { await fn(baseUrl); } finally { await closeService(server); }
}
test('v2 API and consumer exchange an actual HTTP request with matching fields', async () => {
  await withService(2, async (baseUrl) => {
    const result = await requestDemoPayment(baseUrl, { amountMinor: 1250, currency: 'INR' });
    assert.equal(result.amountMinor, 1250); assert.equal(result.currency, 'INR'); assert.equal(result.simulated, true);
  });
});
test('v2 consumer detects that the old v1 API response violates its contract', async () => {
  await withService(1, async (baseUrl) => {
    await assert.rejects(requestDemoPayment(baseUrl, { amountMinor: 1250, currency: 'INR' }), /Contract mismatch/);
  });
});
test('API rejects invalid amounts and malformed payloads rather than recording a payment', async () => {
  await withService(2, async (baseUrl) => {
    for (const body of ['{bad', JSON.stringify({ amountMinor: -1, currency: 'INR' }), JSON.stringify({ amountMinor: 12, currency: 'inr' })]) {
      const response = await fetch(`${baseUrl}/payments`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      assert.equal(response.status, 400);
    }
  });
});
