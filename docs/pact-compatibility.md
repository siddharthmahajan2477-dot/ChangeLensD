# Pact compatibility in Release Readiness

ChangeLens reads the Pact Broker matrix for the saved full commit SHA and the configured Pact environment. The Broker must use that SHA as the Pact application version, with real contracts, published verifications and deployment or release records for the other applications in the environment. Each visible row shows a counterpart version and its verification. When a project approver has matched the participant name to a confirmed Jira consumer, ChangeLens shows that issue and its assignee.

## Enable on the development site

1. Deploy the app and upgrade the Jira installation.
2. As a Jira project administrator, open **Connections → Pact → Open setup**. Enter the public HTTPS broker origin, exact Pacticipant and a dedicated read-only token. Select **Verify and save connection** and approve broker access in Forge. ChangeLens reads that Pacticipant before storing the project credential in encrypted Forge storage. Use a token that limits data visibility to the designated Jira project audience.
3. Under **Release Readiness setup**, choose **Advisory** and enter the exact Pact environment. Set a release target and load readiness. The connection test verifies broker access, while the issue check fetches the candidate's compatibility matrix.

Existing deployment-managed broker, provider, installation, project and token variables remain a fallback when a project credential has not been saved. Keep the broker origin approved through Forge egress.

Advisory mode shows results alongside the existing release checks. Required mode blocks approval when a recorded contract fails or the result is incomplete. Missing deployments, missing verification, unrecognized rows and an empty matrix stay unknown. The app reads up to 500 matrix rows and displays the first 50, with an evidence fingerprint that includes all assessed rows. The app does not publish contracts, trigger deployment or guarantee coverage of applications that have not published contracts.

## Demonstrate a real failure and fix

1. In a test Broker, publish a Checkout contract requiring `amountMinor` from Payments. Record the Checkout version as deployed to the demo environment.
2. Verify a Payments commit that returns only `amount`. Publish the actual failing verification for that commit and load it in ChangeLens. Confirm the failing Checkout version appears.
3. Verify a new Payments commit returning `amountMinor`. Publish the successful verification under the new SHA. Update the ChangeLens release target and confirm the same Checkout version now passes.
4. Check an unverified commit and an environment without deployment records. Both should show unknown. Keep the pilot in Advisory until the team confirms its recorded deployments are accurate.

- [Pact can-i-deploy and deployment recording](https://docs.pact.io/pact_broker/can_i_deploy)
- [Pact matrix selectors](https://docs.pact.io/pact_broker/advanced_topics/matrix_selectors)
