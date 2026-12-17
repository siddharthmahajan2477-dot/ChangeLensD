# Release Passport and post-release evidence

The Release Passport adds an artifact digest and a verified build signature to ChangeLens approval. Jira can then show the signed deployment and canary outcomes for the same artifact.

## Prepare signing keys

Create four independent Ed25519 key pairs and distribute the private keys only to the indicated services. Use PKCS#8 DER encoded as base64url for private keys and SPKI DER encoded as base64url for public keys.

| Key | Private-key holder | Public-key location |
| --- | --- | --- |
| Build | Trusted CI builder | Jira project release policy |
| Deployment | Trusted deployment job | Jira project release policy |
| Rollout | Trusted rollout collector | Jira project release policy |
| Passport | Forge environment | Pinned in deployment jobs and Forge |

Enable **Require an artifact-bound Release Passport** in the project release policy and enter the three public trust keys. Set `CL_PASSPORT_INSTALLATION_ID`, `CL_PASSPORT_PROJECT_ID`, and `CL_PASSPORT_PUBLIC_KEY` in the Forge environment. Set `CL_PASSPORT_SIGNING_KEY` as an encrypted Forge variable. The optional `CL_DEPLOYMENT_RUN_ORIGIN` and `CL_ROLLOUT_RUN_ORIGIN` variables allow links to the corresponding HTTPS controller origins.

## Build, approve and deploy

1. CI produces the artifact. Use the exact digest returned by the trusted build or registry. Construct a JSON statement with `kind: "build"`, a UTC ISO timestamp `at`, and `subject` fields `installationId`, `projectId`, `issueKey`, `commit`, `repoUuid`, `runId`, `artifact` (SHA-256 digest with the `sha256:` prefix), and `environment`. Sign it with `node scripts/sign-release-evidence.mjs build.json` and the build key in `CL_EVIDENCE_PRIVATE_KEY`.
2. The engineer saves the commit, selected CI provider IDs, artifact digest and signed build statement in the Jira issue panel. A separate approver reviews and approves readiness. The approver reloads the view and issues the passport.
3. Immediately before deployment, resolve the **actual** artifact from the registry or trusted deployment input and assemble the expected subject independently. Use `node scripts/verify-release-passport.mjs passport.txt actual-subject.json` with the pinned `CL_PASSPORT_PUBLIC_KEY`. Stop the deployment on nonzero exit. The passport lasts at most ten minutes, bounded by CI and build evidence freshness.

This signed-check step is offline. ChangeLens rechecks live evidence when issuing the passport. An already issued passport can remain valid until its expiry, so request it just before use. The signature proves that the configured builder attested to the digest. It does not independently prove build sandboxing, reproducibility, or a SLSA level.

For GitHub, the release subject uses `provider: "github"` and the numeric repository ID as a string in `repoId`. The Actions run ID is a string in `runId`. Bitbucket subjects retain `repoUuid` and the pipeline UUID in `runId`.

## Record actual outcomes

Use the [common CI deployment receipt command](deployment-receipts.md) to sign and send the actual deployment result.

Use `forge.cmd webtrigger create --functionKey cl-release-outcome` for the intended installation. Send the signed envelope as the raw POST body. The service accepts matching signed events, deduplicates retries and rejects conflicting event IDs.

- Deployment events use `kind: "deployment"`, the release subject, `approval`, `deploymentId`, unique `eventId`, `startedAt`, outcome time `at`, original `passport`, and `state` of `deployed`, `failed` or `rolled-back`. The controller must send the observed outcome and use its actual start time. A rollback uses the original deployment ID and start time.
- Have your trusted deploy job populate `changelens.io/artifact-digest`, `changelens.io/environment`, `changelens.io/deployment-id`, and `changelens.io/approval` annotations on the AnalysisRun. After deployment is recorded, pass the genuine Argo `AnalysisRun` JSON from the authenticated controller and a correlation JSON containing `subject`, `approval`, `deploymentId` and optional `runUrl` to `node scripts/sign-argo-analysis.mjs analysis.json correlation.json`. Use the rollout key in `CL_EVIDENCE_PRIVATE_KEY`. The collector requires matching annotations and maps controller phase and terminal metrics to healthy, failed or inconclusive. A failed canary does not itself prove a rollback.
- Open **Post-release verification** in the Jira issue panel to view the signed outcome, its artifact, metrics, thresholds and allowed run link.

Test digest mismatch, expired passports, invalid signatures, replay, a failed canary and an actual rollback in a non-production environment. Restrict each event producer to its own signing key and choose metrics and run links suitable for the Jira issue audience.

- [Argo AnalysisRun status and metrics](https://argo-rollouts.readthedocs.io/en/stable/features/analysis/)
- [SLSA provenance verification](https://slsa.dev/spec/v1.1/verifying-artifacts)
