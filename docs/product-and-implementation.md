# ChangeLens: product and implementation brief

This brief records intended product behavior and acceptance targets. See [verification status](verification-status.md) for current implementation and live evidence.

## Real data and honest testing requirement

- Production-facing change records, project names, users, task assignments, statuses, timestamps, evidence, dashboards and reports must come from authorized actual inputs, configured organization settings or connected sources. Do not ship hardcoded examples, fabricated counts, simulated notifications or preset pass results as actual operational data.
- Missing or inaccessible data must be visibly unknown, pending or unavailable; never transform it into an empty result, a passing check, a successful notification or a verified test.
- Create a separate controlled demo software service and consumer for end-to-end testing. The scenario and entities are clearly labelled test data, but code changes, test executions, email delivery, Jira issues, assignments and recorded outcomes must actually happen. Never present test results as production customer outcomes.
- Automated unit tests can use explicit isolated fixtures and injected test doubles; these verify local rules only and must not be mistaken for live integration or production evidence.
- Evidence submitted by a person is team-reported. Only identify a result as independently verified when an authorized real integration has verified it; record the source, time and applicable revision.
- Preserve the existing registered app ID. Show unavailable capabilities explicitly until configured and tested.

## Objective and validation

Help a software team turn an engineer-reported change into assigned Jira work, documented testing, an understandable readiness decision, and a reliable audit trail. The candidate audience is a Jira-using software team coordinating a cross-team API or dependency change. Reduced coordination time and improved readiness visibility are hypotheses to test, not established outcomes. Software Teams is the leading direction; the final competition category remains open.

Jira already supports email-created work items and attachments; JSM also has change workflows and approvals. Compare the same scenario with a configured Jira/JSM baseline and relevant marketplace tools. Differentiation must be demonstrated, not asserted from the feature list.

## Complete workflow

1. An admin configures one Jira project, permitted intake, services, owners, change templates, task/check rules, evidence requirements, reminders and approvers. Required checks must be explicit per change type.
2. An engineer reports a planned or completed change through a form or email, with service, reason, source, owner, deadline where known, and optional documents or screenshots.
3. For email received through a configured Jira/JSM channel, the Jira issue already exists; the app processes that issue rather than creating a second parent. For a form submission, create exactly one parent issue. Validate sender permissions, inputs and attachment handling. Unknown or ambiguous service/owner goes to review, not a fabricated match.
4. Generate only configured, applicable tasks and link them to the authoritative issue. Preserve source and evidence attribution. Make duplicate delivery/retries safe; ambiguous cross-channel duplicates require user review, not silent merging.
5. Owners acknowledge and complete their work. Record decisions and link affected tasks. An amended decision makes explicitly linked evidence/reviews potentially stale; require a reviewer to confirm rather than infer every dependency.
6. The engineering team runs real unit, integration or regression tests in its existing tools, submits run links or results, and records failed-to-passed reruns. Manual evidence is labelled team-reported; independently verified status requires an actual verified integration.
7. Where configured, record provided non-secret environment comparisons, rollback plan, owner and actual rollback test evidence. Do not assume access to code, cloud, logs, databases or CI; connected sources require explicit configuration and permissions.
8. Calculate readiness from configured checks and evidence. The release owner explicitly records the decision; the app never silently deploys or declares missing evidence passed.
9. Display owners, deadlines, acknowledgement/completion times, timeline, current summary, blockers and a before/after report based on recorded snapshots. Track temporary workarounds and known evidence-expiry dates with responsible owners and follow-up.
10. Provide a separate secure-note flow linked to the change issue for sensitive context. The local flow implements recipient checks, encryption, expiry, one-time access and audit metadata. Follow the independent security review and live verification requirements before production use.
11. Automatically discover dependency candidates from authorized, configured sources such as Bitbucket dependency manifests and explicitly recorded service or Compass relationships. Show the source, last-checked time, scope, confidence and unsupported sources; distinguish package dependencies from runtime/service dependencies. Treat inferred impact as a candidate for owner review rather than proof of a complete dependency graph. Maintain manual configuration as a fallback.
12. Link authorized Bitbucket pull requests, changes and review states to the change issue and readiness. Support reviewer-facing context and review requests subject to API capabilities and permissions; do not claim to automatically fix code or independently execute tests without a real integration.
13. Link the relevant Confluence pages and propose evidence-backed documentation changes, show the before/after diff and update the page under configured company policy. Default to explicit authorized review before publishing; allow an approved automatic rule only when the organization configures it. Respect page permissions and version conflicts, notify the appropriate owner, and keep a traceable result. Avoid overwriting a concurrent edit.
14. Assess evidence freshness against the explicitly linked code revision, decision revision, environment and recorded time. Treat a missing revision as unknown when revision matching is required; flag evidence from an earlier revision for review. User-reported results remain user-reported.
15. Provide a consumer readiness view for known authorized provider-consumer relationships. Show each consumer's version, owner, evidence source and pass/fail/pending/unknown; never treat an undiscovered or inaccessible consumer as tested.
16. Track quarantine and temporary exceptions with reason, owner, reviewer, evidence and review date; support authorized remove, replace, extend or escalation decisions. Record vulnerability decisions as investigating, affected, not affected or fixed with evidence and human justification, without claiming a complete security scan or automatic exploitability determination.
17. Provide a project-level change activity map in the dashboard. Each square represents a date in the configured timezone. Activity mode uses an explicit recorded-event count; status mode uses a documented priority and a separate legend. Date click opens authorized changes and their Jira links. A day with incomplete source coverage is unknown, not zero; use actual dates, accessible project data and aggregate metrics rather than employee rankings.

## State and correctness rules

- Check states: passed, failed, pending, unknown and not-applicable. A required check cannot be silently made not-applicable; require an authorized decision with a reason.
- Overall readiness: blocked on any required failure or explicitly pending mandatory action; otherwise unknown if required information or evidence is absent/inaccessible; ready only when all applicable mandatory checks satisfy the configured policy. If blocked and unknown coexist, show blocked and list the unknown items.
- Test result provenance: actual source, reporter, event/record timestamps, evidence link or attachment, reported versus verified, and review status. Evidence from a prior decision can be stale. A screenshot alone is not proof of a passing test.
- Release approval is distinct from evidence completeness and from a deployment outcome. Show release only when actually recorded.
- Capture timestamps for received, created, assigned, acknowledged, completed, test result, review and release decision. Retain source event time separately from processing time when available. Missing timestamps and baselines are unknown.
- Preserve errors for email intake, rejected attachments, Jira writes and notifications; expose retry/review paths. Do not silently discard failures. Avoid duplicate or recursive events.
- Respect installation boundaries, existing Jira user permissions and explicitly authorized Jira, Confluence, email and graph scopes. Never include secrets in environment comparisons or untrusted email in privileged instructions.
- Normal inbound email, Jira descriptions/comments and standard attachments are not the encrypted note channel. Do not invite secrets there or claim they were retroactively protected. Secure-note content and keys must not be copied into summaries, Jira fields, notifications, logs, AI prompts, analytics or graph data.

## Secure note security contract

Give users an issue-linked, recipient-restricted note creation and viewing experience. Show only non-sensitive notification content and audit metadata. Support explicit expiry and a proposed one-time-read policy, with an intentional decision about per-recipient access and separate key distribution. A note creation UI, a recipient viewer and a permission-aware audit history are all required surfaces.

Client-side encryption and key handling require an independently designed implementation with established, vetted cryptographic components and security review. Forge KVS `setSecret` is encrypted at rest; it does not by itself prove client-side end-to-end encryption or zero knowledge. Enforce recipient and issue permissions server-side, enforce expiration at read time, and test atomic one-time consumption and concurrent retries. Forge TTL cleanup is asynchronous and reads may return expired data; do not claim immediate irreversible erasure from backups or prevent screenshots. Define lost-key behavior, recipient revocation and retention explicitly.

The winner's source code is available under the repository's current Business Source License 1.1; study the design but do not copy code or UI without an appropriate license review. An externally reviewed provider integration may be considered if it meets the product and hackathon requirements. Report the independent review and Forge runtime results before making production confidentiality claims.

## Usage analytics and privacy

Dashboard metrics derive from actual, permission-filtered events: number of reported changes and completed actions, acknowledgement and completion distributions, pending checks, overdue items, evidence coverage, and secure-note creation/view/expiry counts. Show the date range, population, missing records and last update; do not equate aggregate elapsed time with personal work time or assert savings without a baseline. Audit records and analytics must exclude secret content, encryption keys and sensitive free-text descriptions; apply tenant scoping, role permissions and a documented retention policy.

## Product surfaces

- Configuration: projects, permitted sender/intake, service-to-owner mapping, templates, policies, alerts and approval roles.
- Submission: email and form with missing-field prompts, attachments and source identity.
- Change detail: summary, source, owner, deadline, ordered actions, decisions, evidence, checks, readiness and human decision.
- Team view: assigned actions, deadlines, overdue items, delivery and error states.
- Management view: current blockers, progress, timestamps, documented before/after and exportable or copyable report.
- Activity map: activity-count and status modes with separate legends, date filters and accessible date drilldown; visibly distinguish incomplete source coverage and show last-checked time.
- Audit: who recorded or reviewed each item, source, timestamp and changes. Do not present AI summaries as verified facts.

## Proposed Atlassian architecture; implementation remains to be verified

- Native Jira/JSM mail channel -> existing Jira work item -> Forge issue-created/updated trigger -> replay-safe mapping and configured actions. Jira form path -> Forge handler -> one Jira work item. Persist operation status before retrying remote writes; a Forge storage transaction cannot make a Jira API call atomic.
- Forge UI and resolvers implement configuration, change detail and evidence review. Use least privilege and test access as the relevant Jira user.
- Confluence supplies linked procedures and decisions when explicitly connected and permission-accessible.
- Bitbucket and Confluence integrations are part of the complete requested product, not prerequisites for email/form intake. An organization's connections and permissions determine which sources can be discovered and updated. Use supported Forge product APIs and relevant scopes; handle absent consent and failed access visibly.
- Verify cross-product installation and authorization before committing to an architecture: the current Forge multi-app compatibility documentation lists Jira, Confluence and Compass rather than Bitbucket. The existence of `requestBitbucket` alone does not establish Bitbucket access from a Jira installation. Evaluate the supported Bitbucket installation or authorized OAuth connection for the chosen setup.
- Rovo supplies grounded summaries and reads through supported modules. A Rovo agent invoked by an automation rule cannot invoke action verbs CREATE, UPDATE, DELETE or TRIGGER; implement authorized writes in Forge/Jira automation instead.
- Teamwork Graph consumption or connector must be real, scoped and permitted; the API is Preview and organization-admin access may be required.
- MCP bonus calls for a Forge app exposing tools via Atlassian MCP using rovo:mcp. Implement useful permission-aware tools and test access; do not confuse this with the Forge developer documentation MCP server.
- Marketplace review/listing and a judge installation link have a real distribution conflict: Atlassian states apps with a license in the manifest or submitted to Marketplace cannot use ordinary sharing links. Investigate a separate unlicensed app registration from the same code and confirm competition eligibility with organizers before relying on it. This is a deployment identity issue, not a user-facing product split.

## Business and time measurement

Use the same change scenario with configured native Jira/JSM and with ChangeLens. Measure separately (a) active person-minutes for coordination and evidence retrieval and (b) elapsed notice-to-acknowledgement, test-result-to-review and decision times. Include setup and maintenance effort, false/duplicate links, missing owners and noisy alerts. Repeat with comparable cases and users. A synthetic demo proves operation, not production savings; a real pilot is needed for business impact.

## Access and submission

The judge must be able to install and run the demonstrated app with documented setup. The public YouTube video must be under five minutes; judges need not watch after three minutes, so show the end-to-end workflow early. Submission materials must be English or include English translations. One submission may win up to one grand prize and one bonus prize even if it qualifies for multiple bonuses. The page lists 22 December 2026 12:00 PST, equivalent to 23 December 2026 01:30 IST. Verify current rules before submission.

## References

- Competition rules and bonus criteria: https://codegeist2026.devpost.com/rules
- Judging criteria: https://codegeist2026.devpost.com/
- Jira email: https://support.atlassian.com/jira-cloud-administration/docs/create-issues-and-comments-from-email/
- JSM change workflow: https://support.atlassian.com/jira-service-management-cloud/docs/what-is-the-change-management-workflow-in-service-projects/
- Forge Jira events: https://developer.atlassian.com/platform/forge/events-reference/jira/
- Rovo action limitations: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/
- Atlassian MCP module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/
- Graph limitations: https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/
- Forge distribution: https://developer.atlassian.com/platform/forge/distribute-your-apps/
- Winning Secure Notes submission: https://devpost.com/software/secure-notes-for-jira-coegvb
- Winner's current repository and license: https://github.com/vzakharchenko/Forge-Secure-Notes-for-Jira
- Forge encrypted KVS and TTL behavior: https://developer.atlassian.com/platform/forge/storage-reference/kvs-api-secret/
- Secure Forge app context: https://developer.atlassian.com/platform/forge/app-context-security/
- Bitbucket API from Forge: https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestbitbucket/
- Confluence page update API: https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/
- Compass dependency relationships: https://developer.atlassian.com/cloud/compass/config-as-code/structure-and-contents-of-a-compass-yml-file/
- Forge multi-app compatibility: https://developer.atlassian.com/platform/forge/app-compatibility/
