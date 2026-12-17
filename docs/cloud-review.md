# Deployment & Recovery (Cloud)

Open **Deployment & Recovery (Cloud)** on a Jira issue, or select a project issue in Today and use **Check deployment**. The view shows the signed release outcomes, current approval when available, a manual observation for the latest comparable outcome, and Cloud PDF exports.

## Connect a Cloud Run staging service

Create a dedicated Google Cloud service account with read-only access to the selected Cloud Run service and revisions. The integration needs `run.services.get` and `run.revisions.get`. Use a digest-pinned, single-container staging service for this pilot.

Configure an encrypted Forge development variable using the interactive secret prompt:

```text
forge.cmd variables set --encrypt --environment development CL_CLOUD_RUN_CONNECTIONS
```

The value is a JSON array. Each mapping uses the exact Forge `installationId`, numeric Jira `projectId`, Jira release `environment`, Google Cloud `project`, Cloud Run `region` and `service`, plus the service account `clientEmail` and PEM `privateKey`. Add one mapping per installation, project and environment. Enter credentials via the encrypted prompt. Redeploy the Forge environment to apply the variable and new outbound permissions.

In Jira, choose the environment and select **Check live Cloud Run deployment**. The result compares every positive traffic share on the primary service URL. Tagged URLs outside that split require separate verification in the console. A reconciling service, mutable image tag, multi-container revision or incomplete traffic allocation returns unavailable coverage.

[Cloud Run service status](https://docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.services) · [Cloud Run revisions](https://docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.services.revisions) · [Google service account OAuth](https://developers.google.com/identity/protocols/oauth2/service-account)

## Verify manually

Open the cloud console and enter the observed revision and digest. The observation is linked to the current signed deployment or rollback receipt for the chosen environment. A changed receipt requires a new confirmation. Keep the operator's console check separate from the live API response and the CI receipt.

Cloud Run, AWS ECS, and Azure Container Apps expose different evidence. Verify the selected environment in the provider console after deployment or rollback.

## Connect AWS ECS or Azure Container Apps

Add **one** environment mapping to encrypted Forge variable `CL_NATIVE_CLOUD_CONNECTIONS`. Each record has `installationId`, numeric Jira `projectId`, Jira `environment` and `provider`.

| Provider | Mapping fields | Read requirements and comparison |
| --- | --- | --- |
| AWS ECS (`aws`) | `region`, 12-digit `account`, `cluster`, `service`, `container`, `accessKeyId`, `secretAccessKey`, and `sessionToken` when using temporary credentials | Read the mapped service and its tasks with `ecs:DescribeServices`, `ecs:ListTasks`, and `ecs:DescribeTasks`. The check compares each running task's reported container digest. This is task inventory, independent of load balancer routing. The pilot caps checks at 100 tasks. |
| Azure Container Apps (`azure`) | `subscription`, `resourceGroup`, `app`, `container`, `tenantId`, `clientId`, `clientSecret` | Grant read access to the mapped app and revisions. The check compares digest-pinned images for active revisions receiving traffic on the main ingress. |
| Google Cloud Run (`gcp`) | Use the separate `CL_CLOUD_RUN_CONNECTIONS` setup above | The check reads the configured service and active revision digests. An explicit `gcp` entry in the native map is optional. |

Set secrets with `forge.cmd variables set --encrypt --environment development CL_NATIVE_CLOUD_CONNECTIONS`, then deploy. Configure only workloads whose evidence is appropriate for the Jira project audience. **Check live deployment** runs the selected environment's reader. **Open cloud console** appears when a mapped resource link is available. Review mixed or unavailable coverage in the provider console.

## Record backup and restore evidence

Create an independent Ed25519 recovery signer for the trusted collector or CI workflow. In encrypted `CL_RECOVERY_BINDINGS`, configure one array entry with `installationId`, `projectId`, `environment`, `provider`, `resource`, and `publicKey`. The optional `sourceOrigin` is the exact HTTPS origin for evidence links. Configure the signed endpoint with `forge.cmd webtrigger create --functionKey cl-recovery-outcome` after deploy. Supply the URL as `CL_RECOVERY_OUTCOME_URL` and signing key as `CL_RECOVERY_PRIVATE_KEY` on the trusted runner.

Populate the common receipt from an actual completed backup or completed restore drill. Include:

- `kind` set to `recovery`, `operation` set to `backup` or `restore`, and `status` set to `succeeded` or `failed`
- The exact `installationId`, `projectId`, `issueKey`, `environment`, `provider` and `resource`
- The provider's `recoveryPoint`, a stable unique `eventId`, a UTC `at` timestamp and an optional safe HTTPS `source`

Send `node scripts/record-recovery.mjs recovery.json --send`. A successful restore must reference an earlier signed backup for the same Jira issue, environment, provider and resource. Reuse event IDs on delivery retries. The view shows the latest successful backup and restore evidence with coverage and original source. Backup and restore status is ingested from the collector's signed results.

## Approve rollback from Jira

In encrypted `CL_CLOUD_ROLLBACK_CONNECTIONS`, bind one record to the exact `installationId`, `projectId` and `environment`. Set `owner`, `repository`, immutable numeric `repositoryId`, numeric `workflowId`, protected `ref` and a repository-scoped GitHub `token` with Actions write permission. Use a dedicated workflow and protected GitHub environment.

The trusted workflow accepts these string inputs via `workflow_dispatch`: `request_id`, `issue_key`, `environment`, `deployment_id`, `expected_artifact`, `restore_artifact` and `restore_commit`. Use environment-level concurrency and persist the request ID for idempotency. Before taking action, independently verify the environment and currently deployed digest still match `expected_artifact`. Deploy the exact immutable restore digest through the team's existing deployment command, wait for the controller, then report the observed restored digest and commit.

Jira offers the prior eligible signed deployment on the issue. The requester and approver must differ. The approver needs Jira edit access and must be in project release approvers. ChangeLens rechecks the signed target and reads the cloud before it dispatches. A confirmed dispatch appears separately from a verified rollback. For verification, send a signed rollback outcome with the original deployment passport and deployment ID, the actual `restored` commit and digest, and `rollbackRequestId` equal to `request_id`. An unconfirmed dispatch stays locked against automatic retries. Check GitHub for the original run.

Cloud Activity Graph supports **Week**, **Month**, **Year**, and **Since first recorded outcome**. The graph counts unique signed deployment outcomes in UTC for the selected Jira environment. Coverage limits are printed in the PDF.

- [AWS ECS task inventory API](https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_DescribeTasks.html)
- [Azure Container Apps revisions API](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/container-apps-revisions/list-revisions?view=rest-resource-manager-containerapps-2026-01-01)
- [GitHub workflow dispatch API](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)
