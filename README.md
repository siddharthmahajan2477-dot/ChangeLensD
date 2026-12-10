# ChangeLens

ChangeLens is a Jira-native workspace for reporting changes, assigning work, reviewing evidence and downstream impact, approving a release target, and recording rollout outcomes. It runs on the Jira project page and issue panel as Forge Custom UI built with HTML, JavaScript, CSS, and esbuild. Both entry points enable Jira theming before mounting.

## What ships in this working copy

- The core catalog contains [47 features across eight workflow areas](PRODUCT.md#existing-catalog). The Changes workspace includes project triage, saved browser views, issue detail and next actions, comparison, and a batch review tray.
- The issue panel includes checklist snapshots, grouped evidence requests, dependency and consumer views, printable release reviews, and source links. The operational review log records rollback plans, temporary exceptions, and team-reported vulnerability decisions. Availability depends on Jira access and integration configuration.
- Jira and email intake, duplicate review, reminders and escalation, reports, private notes, and release verification have local implementations. See [verification status](docs/verification-status.md) for their evidence and remaining acceptance checks.

### Optional CRM

Open **CRM** from the project workspace. A Jira project administrator can turn CRM on or off for that project. When enabled, the project view supports accounts, Jira owner search, contacts, plain-text notes, follow-ups, and links to same-project Jira changes. The issue panel shows customer impact for the current issue and lets authorized users link or unlink an account.

Jira users with **Browse Projects** can see CRM records in that project. **Edit Issues** is required to change CRM data, including on the linked issue for a link or unlink. Issue summaries are resolved with the viewer's current Jira access. Disabling CRM hides it and preserves records. Concurrent edits require refreshing the current record and reviewing it before retrying. Store only work contact information and operational context appropriate for project users.

## Local verification

Use Node.js 24 and run these from the ChangeLens directory.

~~~powershell
npm.cmd ci
npm.cmd run build
npm.cmd run check
node --test test-intake/*.test.js test-intake/*.test.mjs test/*.test.mjs
~~~

The separate [demo](demo/README.md) intentionally changes a simulated API contract. It uses local test data and does not establish live integration or customer impact.

## Deploy to the development environment

Use the authenticated Forge CLI and the registered app ID already in the manifest.

~~~powershell
forge.cmd whoami
forge.cmd lint
forge.cmd deploy -e development
~~~

If Forge requests an installation upgrade, target the existing development installation. After deployment, verify both Jira surfaces with a project administrator and a project viewer. Use the [acceptance checklist](docs/acceptance-and-team-checklist.md) and test with the integrations configured for that site.

## Integration setup

- [Postmark email intake](docs/email-intake.md)
- [Bitbucket Cloud and signed PR linking](docs/bitbucket.md)
- [Integration and permission boundaries](docs/integration-review.md)
- [Release readiness](docs/release-readiness.md), [Pact](docs/pact-compatibility.md), and [Release Passport](docs/release-passport.md)
- [Private note review](docs/private-note-review.md)

## Forge LLM release brief

Open **Forge LLM release brief** on a Jira issue and choose **Explain this release**. The brief reads evidence with the current user's access. The optional model prioritizes findings. Source links, owner, change and readiness come from the release record. With AI disabled or unavailable the same evidence remains accessible.

An administrator can enable model usage with `forge variables set -e development CL_LLM_ENABLED true` and redeploy to development. The default is off. Enabling the manifest module requires an installation upgrade. Each explicit request with AI enabled can consume Forge LLM credits. [Atlassian module reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/llm/)

**Ask ChangeLens** opens a shared question panel from Workspace or Diagram. Select any catalog entry and ask in your own words. The selected feature, its controls and supported permission-checked records provide context. Private note contents are excluded. Free-form answers use the same CL_LLM_ENABLED setting as the release brief.

See [Release rehearsals and customer outcomes](docs/release-rehearsals.md) for the four CI checks, signed report setup and verified-deployment follow-up.
"# ChangeLensD" 
