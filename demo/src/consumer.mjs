// Consumer accepts only the v2 response contract. No actual payment occurs.
export async function requestDemoPayment(baseUrl, { amountMinor, currency }) {
  const response = await fetch(`${baseUrl}/payments`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ amountMinor, currency }), signal: AbortSignal.timeout(5000)
  });
  let payload;
  try { payload = await response.json(); } catch { throw new Error('Payment API returned invalid JSON'); }
  if (!response.ok) throw new Error(`Payment API rejected request (${response.status}): ${payload.error ?? 'unknown error'}`);
  if (typeof payload.id !== 'string' || !Number.isSafeInteger(payload.amountMinor) ||
      payload.amountMinor !== amountMinor || payload.currency !== currency || payload.simulated !== true) {
    throw new Error('Contract mismatch: expected simulated v2 response with matching amountMinor and currency');
  }
  return payload;
}
