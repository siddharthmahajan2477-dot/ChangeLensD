# ChangeLens judge guide

1. **Open the test project.** On the team’s development site, use the existing ChangeLens installation. For a fresh site, a Jira administrator must first open the team’s Forge installation link, select the test site and Jira, review access and install. The share link is pending live verification.
2. **Create one issue.** In Jira choose Create. Use the title “CONTROLLED TEST CASE — checkout total” and record the expected outcome in its description. Open the issue’s ChangeLens panel.
3. **Save one criterion.** Open Saved Review Checklists. Add “Checkout preserves the submitted total”, leave the test evidence reference empty and save the checklist. Return to Today and refresh criteria. Look for “No test linked”, the reason and “Link a test”. A Jira-only judge can stop here. No pipeline or signing key is required.
4. **Optional PR check.** Use Jira’s issue linking menu to add a Web link to a Bitbucket pull request in the form https://bitbucket.org/WORKSPACE/REPO/pull-requests/NUMBER. A visible Teamwork Graph PR link also works. The app needs its existing Bitbucket provider configured and the current user needs repository read access.
5. **Inspect warning details.** Refresh criteria and choose “Show linked PR warning signs”. A JS/TS test removal, added skip/focus marker or matching source/test co-edit can produce a file warning. “Diff unavailable” means the app lacks a complete readable patch. Check issue links and permissions. A clean scan applies only to those three checks. The criterion verdict comes from its own evidence.

Use CONTROLLED TEST CASE for all demonstration records. The SAMPLE walkthrough and input hints are examples. This guide’s fresh-site run remains pending until a tester records it.
