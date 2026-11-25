# Bitbucket Cloud connection

ChangeLens can look up a pull request by number or inspect direct npm declarations in the root `package.json` at a full commit SHA. Both use the signed-in user’s Bitbucket permissions. The Jira panel displays results without saving them to Jira. An explicit lookup does not automatically associate the result with the current Jira issue.

1. Create a Bitbucket Cloud OAuth consumer in the test workspace with callback `https://id.atlassian.com/outboundAuth/finish`. Select account read, repository read, pull request read, and Pipelines read. Bitbucket's OAuth pull-request scope also permits some PR interactions. ChangeLens makes GET calls only. If you already configured the ChangeLens provider, add `pipeline` to its manifest scopes and update the OAuth consumer before deployment. Reauthorize the connection when prompted.
2. In the project directory, run `node scripts/enable-bitbucket.mjs YOUR_CONSUMER_KEY` to add the provider and egress destinations to the manifest. The key identifies the consumer. Keep the consumer secret out of the project.
3. Set the Forge development environment variable `CL_BITBUCKET_ENABLED` to `true`, then lint and deploy the development build. Review the additional egress and consent requirements before upgrading the Jira installation.
4. Run `forge.cmd providers configure changelens-bitbucket` and supply the consumer secret to Forge. Upgrade the app on the test Jira site.
5. In an issue panel, open **Bitbucket Cloud**. Enter the workspace and repository slugs and the PR number or full commit SHA. Follow the account connection prompt and repeat the lookup if prompted.

Check a PR and a known commit with an authorized account, then verify a restricted repository is denied. A PR lookup shows the approvals and changes requested that Bitbucket returns. The dependency view reads the selected file without running repository code, returns up to 200 declarations, and omits complex specifiers that can contain credentials. The separate transitive scanner reads a supported npm lockfile at the selected commit. Dependency results are package data and do not establish runtime service impact. This provider adds external egress. Check eligibility implications before using the Bitbucket-enabled build for distribution.

- [Bitbucket Cloud REST and OAuth](https://developer.atlassian.com/cloud/bitbucket/rest/)
- [Forge external OAuth setup](https://developer.atlassian.com/platform/forge/use-an-external-oauth-2.0-api-with-fetch/)

## Automatically link pull requests to Jira

The signed webhook is separate from the OAuth reader. It links PRs to Jira keys from the title or source branch, with at most four keys per event. Use a repository whose PR URLs and numbers can be shown to viewers of the target Jira issues. PR titles and contents remain in Bitbucket.

Set these Forge variables in the target environment:

| Variable | Value |
| --- | --- |
| `CL_BITBUCKET_LINK_INSTALLATION_ID` | UUID of the approved Jira installation. |
| `CL_BITBUCKET_LINK_PROJECT_ID` | Numeric ID of the target Jira project. |
| `CL_BITBUCKET_LINK_PROJECT_KEY` | Target Jira project key, e.g. `CLTEST`. |
| `CL_BITBUCKET_LINK_REPOSITORY` | Exact workspace/repository slugs. |
| `CL_BITBUCKET_LINK_REPOSITORY_UUID` | Repository UUID with braces, as returned by Bitbucket. |
| `CL_BITBUCKET_LINK_SECRET` | Encrypted Forge variable containing a random webhook secret of at least 32 characters. |

After deployment, run `forge.cmd webtrigger create --functionKey cl-bitbucket-auto-link`. In the configured repository, add a webhook for PR creation and update with that URL and the same secret. The Forge app needs Browse Projects and Link Issues permissions on the target Jira issues. Test with a PR referencing a real test issue and look under **Related external links**. Replaying an event upserts the same Jira link. Removing an issue key from a PR does not remove an existing link.

- [Bitbucket signed webhook guidance](https://support.atlassian.com/bitbucket-cloud/docs/manage-webhooks/)
- [Jira remote issue links](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-remote-links/)
