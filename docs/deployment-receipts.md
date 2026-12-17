# Signed deployment receipts

ChangeLens accepts the same deployment outcome from a Node 24 runner on any CI/CD platform. The deployment job or controller supplies the observed release commit, artifact digest, environment and terminal outcome. ChangeLens checks the signed receipt against its saved approval and Release Passport, then shows it in Jira under **Release Readiness → Post-release verification**.

## Configure the deployment job

1. Set up the [Release Passport](release-passport.md) for the Jira project. Configure the policy for GitHub Actions or Bitbucket Pipelines. A build attestation uses the matching provider subject format from that guide.
2. Before deploying, run the existing `scripts/verify-release-passport.mjs` with the independently resolved target. Stop if the commit, immutable artifact digest or environment differs from the approval. Keep the original passport and deployment start time for the receipt.
3. Create the Forge web trigger for the test installation with `forge.cmd webtrigger create --functionKey cl-release-outcome`. Configure its URL in the deployment runner as `CL_DEPLOYMENT_OUTCOME_URL`. Set `CL_PASSPORT_PUBLIC_KEY` to the pinned Forge public key and `CL_EVIDENCE_PRIVATE_KEY` to the deployment-specific private key. The approved builder and canary collector keep their own keys. Set `CL_DEPLOYMENT_RUN_ORIGIN` in Forge if Jira should show a link to your controller.
4. After the controller finishes, write its actual result to `deployment.json`. Run:

   ```text
   node scripts/record-deployment.mjs passport.txt deployment.json --send
   ```

   Without `--send`, the command writes the signed envelope to standard output for delivery by your existing transport. With `--send`, HTTP 200 confirms Forge accepted the receipt. A failed or timed-out delivery can retry with the same observation and same event ID.

## Observation fields

| Field | What the controller supplies |
|---|---|
| `commit` | Full lowercase SHA of the release involved in the deployment. |
| `artifact` | Immutable registry digest, such as a lowercase SHA-256 digest with the `sha256:` prefix. |
| `environment` | Target environment as configured in Jira. |
| `state` | `deployed`, `failed`, or `rolled-back`, based on the finished controller operation. |
| `deploymentId` | Stable ID of the original deployment. |
| `eventId` | Unique ID for this outcome, reused on delivery retries. |
| `startedAt`, `at` | UTC ISO timestamps for the original deployment start and this outcome respectively. |
| `controller`, `runUrl` | Optional controller label and approved HTTPS run link. |
| `restored` | For a rollback, the `commit` and `artifact` actually restored by the controller. |

For a rollback, keep the original release in the top-level commit and artifact fields and use the original passport, deployment ID and start time. Put the restored release in `restored`. Forge requires an earlier accepted deployed event for that deployment before recording rollback. Jira shows the original approved digest and the reported restored digest separately.

The receipt records what the authorized controller reports. Keep the signing step on a trusted runner and populate it from controller or registry results. Keep retry IDs and observations stable. Before production, test matching deployment, wrong digest, failed deployment, and a real rollback in a disposable environment.

[Forge web trigger setup](https://developer.atlassian.com/platform/forge/cli-reference/webtrigger-create/)
