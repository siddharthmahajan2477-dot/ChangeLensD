# ChangeLens isolated payment contract demo

This is a local-only demonstration service and consumer for practicing a software change. It simulates a payment record in memory. It is **not a payment processor**, does not connect to a bank, send funds, use real customer data, or represent production usage. All records disappear when its process stops. It has no Jira, Forge, or ChangeLens integration by itself.

Requirements: Node.js 20 or later. No npm packages or credentials are needed. Run commands from this `demo` directory.

```powershell
npm test
npm run verify:v1
npm run verify:v2
```

`npm test` runs automated tests with real HTTP requests to a short-lived server on `127.0.0.1`. It verifies the v2 response, rejection of the old v1 response, and invalid-input handling. Tests use explicitly fictional inputs only.

The two `verify` commands start a local service, send a real HTTP request, validate the actual response, then stop the service:

- `verify:v1` must fail with exit code 1 because the old service returns `amount` and the consumer expects `amountMinor`. This is an intentional incompatibility, not a tool failure or simulated test pass.
- `verify:v2` must pass with exit code 0 because the changed service returns `amountMinor` as required by the consumer.

To demonstrate a real code change instead of toggling a CLI argument, inspect `src/payment-service.mjs`: v1 returns `amount`; update the v1 response to use `amountMinor`, re-run `verify:v1`, and observe the result. Preserve or revert that edit afterward. A deliberately changed demo scenario is test data, not proof of a customer incident or business savings.

For the Jira workflow, record the exact command, exit status, timestamp, revision or changed file, and link to an actual captured report or CI run. Until a verified integration exists, mark reports as **team-reported**. Avoid real payment data, tokens, or customer information.
