# Try ChangeLens in Jira

ChangeLens helps software teams review a change before they ship it. A Jira work item brings together the change, its owner, linked work, affected customers, and the evidence a release reviewer needs.

- **Install ChangeLens** — [Judge installation link to be added]
- **Watch the demo** — [Public YouTube link to be added]
- **Category** — Apps for Software Teams

## 1. Install and open the app

Open the installation link and choose a Jira Cloud test site where you are a site administrator. Review the requested permissions and install the app. Open a Jira software project and select the **ChangeLens** project tab. In a Jira work item, use the issue’s app controls to open the **ChangeLens workspace** panel.

Use a project where you can create and edit issues and add comments. A project administrator enables CRM for the optional customer impact step. The walkthrough starts from your site's own Jira records. For a fresh project, create the records through the steps below.

## 2. Trace a change in Jira

1. In the **ChangeLens** project tab, search for **Jira Change Reporting**. Open **New change report** and create a Jira issue for a real change you can safely make in a test repository. Enter the affected service, a short description, and the Jira fields your project requires. Note the issue key shown after saving.
2. Open that issue and its **ChangeLens workspace** panel. Search for **Team-Reported Test Evidence**. If you have an actual test result, enter the test name, result, and a reference to the run. Select **Save report as Jira comment**. Check that the issue’s Jira comments show the report and identify it as team-reported evidence.
3. If you have a customer account that is affected by the change and approved for this project, return to the project tab and select **CRM**. A project administrator can enable CRM after confirming the visibility of its records to people who can browse the project. Under **New account**, enter the approved account name. Open the account, expand **Linked Jira changes**, and link the issue key from step 1.
4. Return to the issue panel and open **CRM**. Under **Customer impact**, the account you linked should appear. Select **Open project CRM** to return to the project workspace.

Skip the CRM steps if you have no approved customer account for this change. If you have no test result, leave the evidence unwritten. The issue and its available source records are still reviewable in ChangeLens.

## 3. Try the Rovo agent

If Rovo is available on your site, open **Ask Rovo** and select **ChangeLens Assistant**. Ask it to summarize the issue and show its linked work. Include the issue key you created above. Compare the response with the Jira issue. The agent reads issue context using your Jira access.

## 4. Explore release verification

The quick-start above uses Jira. To review a release with live CI evidence, use a connected Bitbucket test repository, a configured release policy, and a reviewer distinct from the target author. Start with the [Release Readiness setup](release-readiness.md). For artifact signing, digest verification before deployment, and recording signed outcomes, follow the [Release Passport guide](release-passport.md).

## If a step is unavailable

- **ChangeLens tab or panel is missing.** Check that the app is installed on the selected Jira site and that you opened the intended project or issue.
- **CRM is off or read-only.** Ask a project administrator to enable it. Editing and linking require Jira edit permission.
- **The customer link is unavailable.** Confirm the account and the Jira issue are in the same project and that you can open the issue.
- **Release evidence is unknown.** Check the release policy, Bitbucket connection, test step and report, and whether the evidence matches the current target.
