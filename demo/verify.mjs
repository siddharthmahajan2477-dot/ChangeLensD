import { createPaymentService, listenLocally, closeService } from './src/payment-service.mjs';
import { requestDemoPayment } from './src/consumer.mjs';

const version = Number(process.argv[2]);
if (![1, 2].includes(version)) { console.error('Usage: node verify.mjs 1|2'); process.exitCode = 2; }
else {
  const service = createPaymentService({ apiVersion: version });
  try {
    const baseUrl = await listenLocally(service);
    await requestDemoPayment(baseUrl, { amountMinor: 1250, currency: 'INR' });
    console.log(`PASS: v2 consumer accepted actual HTTP response from demo API v${version}.`);
  } catch (error) {
    console.error(`FAIL: v2 consumer could not use demo API v${version}: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (service.listening) await closeService(service);
  }
}
