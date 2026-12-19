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


## Demo polish branch

Build, syntax checks and the full suite passed after each completed task. Task 1 passed 287 tests, Task 2 passed 288, Task 3 passed 289, and Task 5 passed 290. These are local results.

- Task 1 adds a one-click issue entry for the existing incident proof, including stored stage outcomes and expandable binding details. The supported signed incident replay import is Bitbucket-backed.
- Task 2 adds a browser-only sample workspace with labelled fixtures and one-action removal. It writes to no Jira or Forge storage and contains no signed sample report.
- Task 3 adds recovery actions to release readiness, incident proof, Cloud review and AI drafts. A Bitbucket report 404 shows a CI step link only when the exact run, repository and step are identified. The deployed destinations and provider links still require live checks.
- Task 5 presents approved and observed SHA-256 digests together and distinguishes unavailable comparison from mismatch. The new layout and provider coverage still require live Jira acceptance.

No deploy or live verification was performed for these changes. At that checkpoint Tasks 6, 7, 8 and optional Task 4 were pending. Work paused after finding that existing release approval rejects the saved target author but does not independently reject the current Jira assignee when that person is a configured approver.

### Approval gate and remaining demo polish

- **Approval gate.** The server checks saved ownership acknowledgements first, release target authorship second, and the current Jira assignee only if there is no saved acknowledgement. Jira assignment history is used to locate historical acknowledgement records under the existing issue/account keys. Incomplete history, including history beyond the 500-entry lookup limit, leaves approval unavailable with a visible reason. An existing stored approval that fails the current ownership gate is no longer shown as current. Approval reasons are returned by the guarded operation and displayed in release review. The full suite passed 297 tests after this change.
- **Task 6.** The Rovo and MCP issue action now returns release blockers and source coverage gaps. It uses the current user's Jira access and links directly to Bitbucket CI only where the caller's CI read establishes the source. GitHub installation access alone does not establish an individual's GitHub access, so the action points to the authorized Jira issue and states the gap. The read-only release evaluation does not register a review watch or start Bitbucket consent. Jira comment drafting and confirmation are unchanged. The full suite passed 299 tests.
- **Task 7.** The Home capability-limits screen renders the seven statements from src/navigation/capability-limits.js. Build, syntax checks and all 300 tests passed, including the GitHub credential and repository-scoped token tests. The Forge manifest parsed locally.
- **Task 8.** No reliable stored Start evidence review event or same-candidate evidence-pack completion timestamp was found. No metric was emitted. Release approval time and issue views were not used as substitutes.
- **Optional Task 4.** Skipped. The two-record live-evidence index cannot support catalogue-wide Beta labels. The existing catalogue and labels remain as they were.

No deploy or live Jira verification was performed. Live acceptance remains pending for owner reassignment, assistant source access and the capability-limits screen.

### Final push recheck

The final approval write now rechecks the saved candidate and Jira ownership and shares an issue-scoped storage lease with acknowledgement writes. A regression test exercises a competing acknowledgement and verifies that its historical record is resolved after reassignment. The AI blocker action remains read-only, uses the caller's Jira permissions, and does not register review watches. Local build and syntax checks passed and the full suite passed 301 tests. No push, deploy or live Jira verification was performed.

## Final demo verification (2026-12-19 09:58:25 UTC)

- Deployment: NOT LOGGED IN. Forge deploy and installation upgrade were skipped. The installed development version number was unavailable. Live checks used the existing development installation.
- Project checklist configuration: saved one required check, Checkout records exactly one charge. The existing three-check issue snapshot and bound evidence were preserved. Its checkout and rollback rows still have pending checklist results, and release readiness is blocked.
- Live verified on CLTEST-7: evidence age limit of 168 hours, verified incident proof badge, readable task timestamp, cleaned check titles, Complete/Incomplete task cards without checkboxes, and removal of all visible sample fixtures. The sample renders in the browser without persisting fixture records.
- The live Diagram displayed 2 Verified and 65 Beta entries. Internal entries were hidden. Jira Change Reporting had a Verified label without a completed report submission verified in this pass. Its Beta correction is present locally.
- The approval action was absent. The screen displayed "You saved the release target for this candidate." No approval was submitted. No separate eligible account was available.
- Implemented, live pending: updated feature chips and Start evidence review. The control was absent from the installed build and no event was written.
- Pending: development deployment and version confirmation, a fresh signed replay if a new single-check issue snapshot is saved, and second-account approval verification.
- Local suite: 304 passed, 0 failed.

## Verdict consolidation

- Phase 0 inventoried incident receipts, proof, aggregate readiness, approval eligibility and recorded approval state.
- Phase 1 routes incident proof and aggregate readiness through the same evaluator while preserving their separate meanings. Imported incident receipts include a versioned binding. Legacy receipts remain readable without an in-place update.
- Phase 2 shares the read-time evidence deadline across the incident, release CI and signed evidence paths. Incident receipts at the freshness boundary return EVIDENCE_AGED.
- Phase 3 separates readiness blockers from role exclusions in the approval flow. The server resolves eligibility and rechecks it before writing under the existing ownership lock.
- Phase 4 stores the Forge runtime version and environment on the first workspace request for a version. A deployment timestamp is available only when CL_DEPLOY_PROVENANCE contains a matching confirmed deployment record with version and at fields. The capability screen exposes the stored record under Deployment diagnostics.
- Phase 5 records local verification. No deploy or live Jira verification was performed. Installed provenance and the approval flow still need a live run.
