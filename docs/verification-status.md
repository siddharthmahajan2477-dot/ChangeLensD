# ChangeLens verification status

## Local checks

The build and syntax checks pass along with 181 selected tests. Local browser checks exercised the project page and issue panel at 390 and 1520 pixels in light and dark themes using a simulated Forge bridge. They covered the 68-entry map, draft preservation across views, pinning a shared sticky note and opening its feature link. Repeat these checks with real Jira permissions and an installed build for live acceptance.

## Verified on the earlier Jira test deployment

- ChangeLens created Jira issues CLTEST-1 and CLTEST-3. The latter displayed the requested assignee, priority and due date.
- The duplicate check found CLTEST-1 by summary. ChangeLens created CLTEST-4 as a subtask of CLTEST-3 and showed the linked items and Jira field history.
- Jira comments showed a team-reported test result, a checklist snapshot, and a human hold decision. The project checklist template loaded into an issue. The later checklist flow restored structured snapshots and displayed blocked and unknown cases.
- The Confluence reader loaded page 5931009. Native Jira intake recorded CLTEST-6 as needing review. The Rovo assistant summarized CLTEST-3 and CLTEST-6.

The batch of 13 workflow additions have local implementations. The scheduled exception scan, email delivery and threading, Jira event invalidation, Graph, Bitbucket and Confluence integrations still need live acceptance on the updated installation. Forge lint requires an authenticated CLI session.

## Current working copy

| Area | Local coverage and remaining validation |
|---|---|
| Workspace | Vanilla Jira Custom UI, 47-feature directory, search and keyboard navigation, triage and saved views, change detail, comparison, and batch selection. The newest views still need acceptance in the Jira iframe in both themes. |
| Optional CRM | Both Jira surfaces, project opt-in, accounts, contacts, notes, follow-ups, and customer impact for linked changes. Local tests cover permissions, payload identity, concurrent mutations, issue visibility, and user interactions. Run the two-user Jira smoke test after deploying. |
| Intake | Native Jira trigger, Postmark gateway, bounded attachments, reconciliation and duplicate review. Verify a real authorized message and its resulting Jira record with the configured mailbox. |
| Evidence and impact | Structured checklist snapshots, grouped evidence requests, reported test evidence, freshness, bounded Jira relationship discovery, consumer mapping, Bitbucket Pipelines and Pact adapters. Verify source permissions and real evidence against the configured artifact. |
| Integrations | Confluence read and reviewed proposals, Bitbucket OAuth and signed PR links, Teamwork Graph, Rovo, and Atlassian MCP. Validate each enabled integration on its actual site. The earlier Graph test returned an error or incomplete data. |
| Notifications and reporting | Personal reminders, retry/history, escalation, activity calendar, reports and saved baselines. Verify scheduled recovery, actual receipt of a test notification and historical coverage. |
| Private notes | Local one-time encrypted note workflow with expiry, revocation and access history. Independent review and a two-user Forge runtime test remain open. |
| Release records | Configured release approval, a printable current review, evidence packs, artifact binding, signed deployment/rollback and canary records. The operational review log holds environment comparisons, rollback plans, exception reviews, and vulnerability decisions in Jira comments. Verify printing in the Jira iframe, the approved digest, and signed callbacks with the test CI and rollout controller. |

The [product brief](product-and-implementation.md) also tracks decision-linked evidence invalidation across the Jira workflow, automated follow-up on exception expiry, broader evidence and operational analytics, and real pilot measurement. The operational review log is a Jira comment history. It does not expire or enforce exceptions automatically or feed vulnerability decisions into release readiness.

## Data policy

Use authorized source data in operational views. Keep fixtures and examples labeled and separate. Represent missing evidence, partial coverage, and permission failures explicitly. Keep confidential content and credentials out of test fixtures, logs, and analytics.

The optional Forge LLM release brief has local coverage for ranking, source preservation and fallback. A live model invocation in the upgraded development installation is pending.

The five release rehearsal and follow-up workflows are implemented. A local CI fixture executed the four rehearsal matrices against Git commits. A provider-adapter test covered the CRM owner, verified deployment, update and reply path. Live Bitbucket evidence import, Jira notification delivery and mailbox acceptance remain pending.
