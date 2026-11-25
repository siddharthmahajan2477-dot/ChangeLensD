# Pact compatibility in Release Readiness

ChangeLens reads the Pact Broker matrix for the saved full commit SHA and the configured Pact environment. The Broker must use that SHA as the Pact application version, with real contracts, published verifications and deployment or release records for the other applications in the environment. Each visible row shows a counterpart version and its verification. When a project approver has matched the participant name to a confirmed Jira consumer, ChangeLens shows that issue and its assignee.

## Enable on the development site

1. Configure Bitbucket OAuth first if it is part of the pilot. Run `node scripts/enable-pact.mjs https://your-broker.example.com` in the project directory to allow egress to the exact broker origin.
2. In the target Forge environment set `CL_PACT_BROKER_ORIGIN`, `CL_PACT_PROVIDER`, `CL_PACT_INSTALLATION_ID`, and `CL_PACT_PROJECT_ID` to the approved broker origin, Pact provider name, Jira installation ID and numeric Jira project ID. Store `CL_PACT_BROKER_TOKEN` as an encrypted Forge variable. Use a dedicated read-only broker credential and a broker or access policy that limits visibility to the designated project audience. Broker data is read using that shared credential by users who can browse the configured Jira issue.
3. Deploy and upgrade the development installation. Under **Release Readiness setup**, choose **Advisory** and enter the exact named environment in Pact Broker. Set a release target on a Jira issue. Use **Load release readiness** to see the Pact matrix result.

Advisory mode shows results alongside the existing release checks. Required mode blocks approval when a recorded contract fails or the result is incomplete. Missing deployments, missing verification, unrecognized rows and an empty matrix stay unknown. The app reads up to 500 matrix rows and displays the first 50, with an evidence fingerprint that includes all assessed rows. The app does not publish contracts, trigger deployment or guarantee coverage of applications that have not published contracts.

## Demonstrate a real failure and fix

1. In a test Broker, publish a Checkout contract requiring `amountMinor` from Payments. Record the Checkout version as deployed to the demo environment.
2. Verify a Payments commit that returns only `amount`. Publish the actual failing verification for that commit and load it in ChangeLens. Confirm the failing Checkout version appears.
3. Verify a new Payments commit returning `amountMinor`. Publish the successful verification under the new SHA. Update the ChangeLens release target and confirm the same Checkout version now passes.
4. Check an unverified commit and an environment without deployment records. Both should show unknown. Keep the pilot in Advisory until the team confirms its recorded deployments are accurate.

- [Pact can-i-deploy and deployment recording](https://docs.pact.io/pact_broker/can_i_deploy)
- [Pact matrix selectors](https://docs.pact.io/pact_broker/advanced_topics/matrix_selectors)
