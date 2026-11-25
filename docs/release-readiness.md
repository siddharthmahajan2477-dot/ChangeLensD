# Release Readiness setup and pilot

## Set up a Jira project

1. In ChangeLens, configure one or more project approvers under Project workflow rules. Assign an engineer as the Jira issue owner and use a different reviewer.
2. Save the mandatory release check names in the project checklist template.
3. Enable Bitbucket OAuth with Pipelines read scope. Open **Release Readiness setup**, set the repository UUID and release branch, and map a repository-defined custom pipeline and test step to the release environment. Use the configuration-source value from an actual trusted repository run. Save the policy and test the connection.
4. Run the custom pipeline for the release branch commit. Make the required step publish its test reports. In the Jira issue panel, save the full commit SHA, run UUID and step UUID.
5. Update the issue checklist with the same release revision and environment. Review linked consumer relationships and resolve any blockers.
6. Load **Release Readiness** as the reviewer. Check the displayed run link, results and active policy. Approve the reviewed snapshot, then download the JSON record. The same reviewer can export prior records when they still have Jira issue and Bitbucket repository access.

The connection check verifies repository identity, branch visibility and Pipelines read access. The readiness check requires returned repository configuration provenance, step identity, exact branch head and pipeline commit, the configured custom pipeline and step, the test counts, fresh completion time, and the required Jira checks. Missing Bitbucket fields produce **Unknown**. The environment shown is the project policy's mapping to the CI pipeline. Confirm the pipeline actually targets that environment during onboarding. This flow records a release decision and leaves deployment to the delivery system.

## Pilot and Marketplace handoff

Use a controlled Jira project and a real test repository. Test OAuth loss, inaccessible linked work, tenant and role isolation, simultaneous approval clicks, failed or missing reports, expired evidence, policy changes, and a new branch commit after approval. Confirm archive access fails when repo access is removed. Measure time to collect evidence, reviewer follow-ups and stale results caught against the team's existing Jira process. Record the sample size and the workflow used for the comparison.

Before selling, verify the Forge license behavior in development, inventory stored data and egress, document retention and deletion, prepare privacy and security disclosures, and identify a support and incident contact. Confirm connector permissions and Marketplace eligibility with the final installed manifest. Commission the independent private-note review separately.

- [Bitbucket Pipelines test reports API](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-pipelines/)
- [Forge Marketplace listing requirements](https://developer.atlassian.com/platform/marketplace/listing-forge-apps/)
