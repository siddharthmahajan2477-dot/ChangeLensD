# Release rehearsals

Open a rehearsal on its Jira issue from Workspace or Diagram. The four CI workflows display signed reports from your own CI jobs. A new installation starts with empty histories.

## Run the check

Use a disposable, isolated CI job with trusted local Git checkouts, Git, Node and a team-owned Node check driver. Retain every commit in the matrix in the local object store. Configure the release policy and its build signing public key in ChangeLens. Set the matching Ed25519 PKCS8 base64url private key in the CI secret CL_REHEARSAL_SIGNING_KEY. Scripts and repository content executed in the job must be trusted; a temporary Git checkout is not a security boundary.

Create a JSON configuration with the following fields.

| Field | Value |
|---|---|
| feature | Exact ChangeLens feature name from the table below |
| repository | Path to the primary local Git checkout |
| secondRepository | Second local checkout for rollout rehearsal |
| check | Absolute path to the same trusted Node driver for every stage |
| reference | Documented commitment, incident reference or change pair that reviewers may share with Jira issue readers |
| issueKey, projectId, installationId | Jira issue key, project ID as a string and Forge installation UUID |
| repoUuid, runUrl | Configured Bitbucket repository UUID without braces and the actual pipeline results URL |
| versions | Object with the keys below, each set to a full 40-character commit hash |

| Feature | Version keys | Execution |
|---|---|---|
| Test two changes together | base, a, b | Check the merge base, A, B, then a real merge. A Git conflict and a combined test failure appear separately. |
| Replay a resolved incident | bad, fixed, candidate | Use a sanitized regression fixture. The failing known-bad control and passing fixed control establish whether the candidate result is meaningful. |
| Rehearse rollout and rollback | baseA, a, baseB, b | Check both services in both rollout orders, including an intermediate rollback in each order. |
| Rehearse a customer promise | before, rollout, fixed | The driver exercises one commitment at each stage. For invoice-link continuity, create the test invoice once, retain its link in CL_JOURNEY_STATE and assert that the same link opens after each change. |

Run from the ChangeLens checkout:

```sh
node scripts/run-rehearsal.mjs rehearsal.json rehearsal.cl1
```

The driver runs in the primary checkout. CL_SECONDARY points to the second checkout for rollout checks. CL_STAGE identifies the stage. To associate a tested artifact, write its actual sha256 digest to the path in CL_REHEARSAL_ARTIFACT_FILE. The rollout view links the release passport when the recorded digest and commit match the current approved artifact. CL_JOURNEY_STATE is a directory shared by stages and resets between the two rollout orders. The driver is responsible for starting the test services, exercising the journey and cleaning up its processes. Exit 0 for a pass, 1 for an observed assertion failure, and another code for missing prerequisites or unavailable evidence. The runner writes an evidence report even when a check fails. Inspect the signed result before using it in a build gate.

Retain rehearsal.cl1 as a CI artifact. Paste its contents into the matching issue feature and choose **Save verified run**. The app validates the signature, installation, project, issue, repository, stage sequence and pipeline URL. Imported reports are shared with people who can browse the issue. Open the run to inspect the original logs.

## Customer promise follow-up and outcome

Link the issue to an enabled CRM account with an owner and a contact whose email matches the verified intake sender. The account owner can opt in to Jira reminders before a deployment. An accepted signed deployment event queues a notification for that owner. After deployment the owner selects the account and verified deployment, previews the email and explicitly confirms sending. Preserve the CL-PROMISE reference in the reply. ChangeLens associates the authenticated inbound reply with the matching update and links its Jira comment. An ambiguous or untagged reply stays in the normal email thread.


## Incident deployment gate

From a trusted pipeline configuration, pass `--incident-gate` after the output filename and set `reviewedSuiteSha256` in the configuration to the SHA-256 of the independently reviewed driver. Pin this digest outside the candidate branch. The driver must return 42 exclusively for the specific incident assertion (for example, two settled charges). Return 0 for a successful assertion and a different exit code for setup failures. Existing reporting mode retains its original exit-code contract.

The gate writes its signed report before returning 0 for a passing candidate or 2 for an assessed non-passing run. Configuration or execution errors also block deployment. Retain the current job’s report even on failure, preserve the original exit status when publishing, and require both this gate and Passport verification before deploying. Use a fresh artifact path per run. Only run trusted code in this runner; a separate isolated executor is required for untrusted candidates.

### Link an incident run to a saved criterion

Save the checklist for the current release commit and environment. In the criterion evidence reference field, enter `cl-suite:` followed by the 64-character SHA-256 of the reviewed test driver. In gate mode, set the runner configuration field `criterion` to an object such as `{"snapshotId":"12345","checkId":"1"}`, using the actual Jira checklist comment ID and the one-based position of the criterion. Bitbucket supplies `BITBUCKET_PIPELINE_UUID`. Import the signed report in Replay a resolved incident. Current criterion verdicts appear above the historical runs. Saving another snapshot requires a matching new report.
