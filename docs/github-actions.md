# GitHub Actions release evidence

ChangeLens supports one CI provider per Jira project release policy. Choose **GitHub Actions** under **Connections → Configure project release policy**. Existing Bitbucket policies continue to use Bitbucket.

## Configure a repository

1. A GitHub administrator creates a dedicated GitHub App in the customer account or organization. Grant read-only repository permissions for Actions, Contents, and Pull requests. Install it on the selected repository and generate its private key.
2. In Jira, a project administrator saves a GitHub Actions release policy with the repository ID, branch, workflow ID, job, step, and environment.
3. Open **Connections → GitHub Actions**. Enter the numeric App ID from the app settings, the installation ID from the GitHub installation settings URL, and the full PEM private key. Click **Verify and save GitHub connection**. The key is saved in encrypted Forge storage after GitHub confirms the configured repository, branch, and active workflow.
4. Use **Test saved GitHub connection** to retest. ChangeLens obtains a short-lived token limited to the configured repository. Repeat verification with a new key to rotate credentials, then revoke the old key in GitHub. Existing saved repository token connections can still be read.

The credential authorizes the app to show limited release evidence to Jira users who can browse the configured project and issue. Connect only repositories whose release evidence that Jira audience may see. The external URL still requires the viewer's own GitHub access. Rotate or remove the binding when the repository disconnects.

## Configure the GitHub workflow

Use a trusted workflow on a protected release branch with a `push` or `workflow_dispatch` trigger. Configure the job and named step to execute the actual tests and fail the workflow on failure. Keep `continue-on-error` disabled for the required job and step. GitHub provides job and step outcomes here, so ChangeLens displays the verified step outcome without a test-case count. GitHub also supports the artifact-bound Release Passport and signed deployment outcomes. Signed incident rehearsal imports still use the Bitbucket policy. See [deployment receipts](deployment-receipts.md) for CI setup.

## Verify the Jira workflow

1. Open the release target in **Release Readiness Dashboard** and enter the full branch commit SHA. Copy the numeric Actions run ID and job ID from the GitHub run and job URLs.
2. Optionally enter the pull request number. Put the Jira key in the PR title or source branch. It must match the selected commit by PR head or merged commit.
3. Save the target and load readiness. A successful run and required test step on the current branch commit should show ready GitHub evidence. Approval also requires the usual Jira checks and a separate approver.
4. Run a deliberately failing test and confirm it blocks. Push another commit and reload the original saved target to confirm older evidence is blocked. After a rerun, select the job ID belonging to the new attempt.
