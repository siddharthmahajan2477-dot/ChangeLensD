import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

// Local demonstration only: calculations and in-memory records; no funds move.
export function createPaymentService({ apiVersion = 2 } = {}) {
  if (![1, 2].includes(apiVersion)) throw new Error('API version must be 1 or 2');
  const payments = new Map();
  const send = (res, status, data) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  return createServer(async (req, res) => {
    if (req.method === 'POST' && req.url === '/payments') {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (Buffer.byteLength(raw) > 4096) { send(res, 413, { error: 'Request too large' }); return; }
      }
      let input;
      try { input = JSON.parse(raw); } catch { send(res, 400, { error: 'Invalid JSON' }); return; }
      if (!Number.isSafeInteger(input?.amountMinor) || input.amountMinor <= 0 ||
          typeof input.currency !== 'string' || !/^[A-Z]{3}$/.test(input.currency)) {
        send(res, 400, { error: 'Provide a positive integer amountMinor and a three-letter uppercase currency' }); return;
      }
      const record = { id: randomUUID(), amountMinor: input.amountMinor, currency: input.currency };
      payments.set(record.id, record);
      // The response shape is deliberately different to demonstrate an actual contract break.
      const amount = apiVersion === 1 ? { amount: record.amountMinor } : { amountMinor: record.amountMinor };
      send(res, 201, { id: record.id, ...amount, currency: record.currency, simulated: true });
      return;
    }
    send(res, 404, { error: 'Route not found' });
  });
}

export async function listenLocally(server) {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return `http://127.0.0.1:${server.address().port}`;
}
export async function closeService(server) {
  await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
}
