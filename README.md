<a href="JUDGE_GUIDE.md">
  <img src="doc_assets/readme/banner.gif" alt="ChangeLens. Animated Jira release review connecting cloud, AI, and signed proof." width="960">
</a>

# ChangeLens

Bring change requests, test results, cloud deployment evidence, and release reviews together in Jira.

[Judge walkthrough](JUDGE_GUIDE.md) · [Live verification](LIVE_VERIFICATION.md) · [Product catalog](PRODUCT.md) · [Privacy policy](https://github.com/siddharthmahajan2477-dot/changelens_legal/blob/main/PRIVACY.md)

## Cloud to rollback, in one Jira issue

![Illustrative walkthrough of connecting cloud and AI, reviewing a Jira issue, and recording signed rollback evidence](doc_assets/readme/cloud-rollback.gif)

The operator performs the rollback in the cloud console. ChangeLens records the signed outcome in Jira.

## From workspace to signed proof

<table>
<tr>
<td width="50%"><a href="PRODUCT.md"><img src="doc_assets/readme/workspace-card.png" alt="01 Workspace. Triage changes, assign ownership, and open the relevant checklist."></a></td>
<td width="50%"><a href="docs/cloud-review.md"><img src="doc_assets/readme/cloud-card.png" alt="02 Cloud. Connect a provider and read deployment status for the selected environment."></a></td>
</tr>
<tr>
<td width="50%"><a href="docs/ai-connections.md"><img src="doc_assets/readme/ai-card.png" alt="03 AI Connections. Use Rovo or a compatible MCP client to explain accessible evidence."></a></td>
<td width="50%"><a href="docs/release-rehearsals.md"><img src="doc_assets/readme/proof-card.png" alt="04 Verified proof. Open the signed CI run and export the release review as a PDF."></a></td>
</tr>
</table>

> [!TIP]
> **Start in Jira.** Open the ChangeLens project tab for triage and reports. Open the ChangeLens panel on a work item to review its evidence.

## Connect cloud evidence and AI

| Deployment & Recovery (Cloud) | AI Connections |
| --- | --- |
| ![Illustrated cloud provider overview](doc_assets/readme/cloud.png) | ![Illustrated overview of Rovo and external MCP client options](doc_assets/readme/ai.png) |
| In Jira, open **Connect Cloud**, choose your provider and workload, then test and save the connection. Select the environment and run **Check live deployment**. Supported signals depend on the provider and workload. | Use **ChangeLens Assistant** in Rovo or copy the MCP URL from **AI Connections** and authorize it in a compatible client. Ask “What’s blocking this release?” and follow the evidence links. |

Cloud checks read provider-reported state. AI can explain the recorded context available to it. Release approval stays with an authorized human reviewer.

[Cloud setup and signal coverage](docs/cloud-review.md) · [AI and MCP setup](docs/ai-connections.md) · [Bitbucket](docs/bitbucket.md) · [GitHub Actions](docs/github-actions.md)

## See the proof on a real run

> [!NOTE]
> In the controlled checkout demo, the assertion **Checkout records exactly one charge** reproduced the original failure, passed on the fix, and passed on the candidate. The signed result appeared as **Verified** on that criterion in Jira. The overall release remained **Blocked** while separate checklist work was pending.

Open **Replay a resolved incident → Acceptance criteria and proof → Open matching pipeline run** to trace the verdict to its source. In **Release Readiness**, use **View PDF** or **Download PDF** to capture the review.

[Controlled Bitbucket run #6](https://bitbucket.org/one-atlas-tdnn/changelens-judge-controls/pipelines/results/6) · [Release rehearsal setup](docs/release-rehearsals.md) · [Release Passport](docs/release-passport.md)

## Develop locally

ChangeLens uses Forge Custom UI on the Jira project page and issue panel. Use Node.js 24 and run the following from the repository root.

~~~powershell
npm.cmd ci
npm.cmd run build
npm.cmd run check
node --test test-intake/*.test.js test-intake/*.test.mjs test/*.test.mjs
~~~

Before running Forge commands, set `CHANGE_LENS_FORGE_APP_ID` to the registered app ARI, `CHANGE_LENS_BITBUCKET_CLIENT_ID` to the Bitbucket OAuth consumer key, and `CHANGE_LENS_GMAIL_CLIENT_ID` to the Google OAuth client ID in your shell. Configure the OAuth secrets through Forge.

For an authenticated Forge development environment:

~~~powershell
forge.cmd whoami
forge.cmd lint
forge.cmd deploy -e development
~~~

[Acceptance checklist](docs/acceptance-and-team-checklist.md) · [Integration permissions](docs/integration-review.md) · [Verification status](docs/verification-status.md)

Support is available at [codetrix001@gmail.com](mailto:codetrix001@gmail.com).
