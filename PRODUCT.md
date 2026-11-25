# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Change reporters submit a software change and its context from a Jira project.
- Change owners inspect linked work, track dependencies, add evidence, and prepare the change for review.
- Reviewers and approvers assess evidence, consumer impact, and the release target before recording a decision.
- Project administrators configure templates, ownership rules, integration settings, and optional CRM.
- Account owners use the optional CRM feature to connect customer follow-ups and impact to relevant Jira changes.

## Product Purpose

ChangeLens is a Jira-native workspace for software changes from intake through release review and rollout. People should be able to identify the change, its owner, the evidence behind a decision, and any blocker or next action from the same Jira context.

## Positioning

The Jira work item anchors the workflow. ChangeLens connects ownership, evidence, dependencies, release decisions, and deployment records through labeled relationships and links back to their sources. The Changes workspace organizes engineering work. CRM is a distinct optional feature for managing customer accounts, contacts, and their relationship to that work.

## Operating Context

- Forge Custom UI runs on a Jira project page and inside a Jira issue panel. Jira permissions govern access to work items. External tools also require their own configuration and access.
- Project work covers intake, settings, and cross-issue review. Issue work covers context, checklist, evidence, impact, and release review.
- Existing integrations and surfaces include Confluence, Bitbucket, Teamwork Graph, Rovo, Atlassian MCP, Postmark email intake, Pact, and signed deployment or rollout records. Availability depends on the project, installation, configuration, and source access.
- Default workflow map order is Intake → Work Tracking → Evidence & Impact → Release Review → Deployment. Integrations, Reminders & Reports, and Private Collaboration support multiple stages. Every part remains directly accessible.
- Shared project links use supported Jira and Forge navigation. Issue sharing uses the supported Jira issue link. The issue panel may need to be opened in Jira.

## Capabilities and Constraints

### Existing catalog

The inventory has 47 existing features in eight parts. The catalog and its indexed actions live in `src/navigation/catalog.js` and `src/navigation/feature-details.js`. CRM is an additional feature and has its own directory and search entry on both Jira surfaces.

| Part | Existing feature names |
|---|---|
| Intake & Duplicate Review | Jira Change Reporting, Automatic Jira Intake, Postmark Email Intake, Mailbox Gateway Verification, Email Attachment Uploads, Email Intake Recovery, Cross-Channel Duplicate Review, Shared Change IDs |
| Ownership & Work Tracking | Service-Based Owner Assignment, Automatic Jira Subtasks, Owner Acknowledgement, Linked Work and Subtask Tracking, Jira Change Timeline, Jira Attachment and External Link Viewer |
| Evidence & Dependency Impact | Project Checklist Templates, Saved Review Checklists, Team-Reported Test Evidence, Evidence Freshness Checks, Bitbucket Pipelines Test Evidence, Direct and Transitive npm Dependency Scanning, Consumer Impact Mapping, Consumer Readiness, Pact Consumer Compatibility |
| Integrations & AI Assistance | Bitbucket Cloud Pull Request Lookup, Automatic Bitbucket-to-Jira PR Linking, Teamwork Graph Pull Request Lookup, Confluence Page Reader, Confluence Proposals, Diffs, and Reviewer Approval, Rovo ChangeLens Assistant, Atlassian MCP Tools |
| Reminders & Reporting | Personal Deadline Reminders, Reminder History and Retry, Manual and Scheduled Escalation, Jira Activity Calendar, Project Reports and Saved Baselines, JSON Report Export |
| Private Collaboration | One-Time Encrypted Private Notes, Private Note Expiry, Revocation, and Access History |
| Release Readiness & Approval | Guided Release Readiness Setup, Release Readiness Dashboard, Release Approver Controls, Release Approval Snapshots, Release Evidence Pack Export |
| Deployment & Verification | Artifact-Bound Release Passport, Pre-Deployment Passport Verification, Signed Deployment and Rollback Records, Argo Canary Verification |

### Agreed update scope

Items below include local foundations and planned work. The checklist defines the scope of the design update.

| Area | Update list |
|---|---|
| Visual design | Neutral workspace palette, eight category accent colors, labeled status badges, compact typography and spacing, desktop and narrow Jira layouts, light and dark themes, keyboard navigation and visible focus, stable loading states |
| Jira Changes workspace | Changes table, clickable change rows, selected change detail panel, clickable project counters, project triage filters, saved change views, reporter/owner/reviewer shortcuts, issue-specific signals, next-action card, action inbox, batch review tray, two-issue comparison, differences-only view |
| Optional CRM | Project-level CRM toggle, customer accounts, account ownership, customer contacts, account notes and activity, customer follow-ups, linked Jira changes, customer impact view, CRM directory entry |
| Workflow map and navigation | Eight-part workflow map, clickable category cards, clickable feature rows, Browse All 47 Existing Features, desktop feature preview, inline feature expansion, workflow connection highlights, labeled feature relationships, related feature links, sticky search and breadcrumbs, quick switcher, pinned and recent features, compact view, issue switcher, resume last feature, back-to-context navigation, scroll position restore, shareable project feature links, Jira issue links |
| Search | Feature-only search, action and settings search, parent feature labels, Jira location labels, search filters, search aliases, typo suggestions, search result previews, matched text highlights, direct control focus |
| Evidence, impact, and release review | Change Journey timeline, timeline source filters, dependency impact map, consumer impact matrix, incoming and outgoing link filters, direct and second-hop views, relationship record details, coverage and verification states, release readiness board, blocker details, evidence lineage, evidence source badges, source preview panel, original record links, checklist evidence picker, grouped evidence requests, approved vs current comparison, changes since last review, release review mode, print-friendly release review |
| Setup, feedback, and recovery | Integration health, integration setup progress, admin settings directory, permission and setup states, section-level refresh, Last Checked indicators, contextual save feedback, saved Jira comment links, unsaved change indicators, draft recovery, concurrent edit comparison, approval/publish/revoke confirmations, sample change walkthrough, contextual field help |

CRM is enabled per project and has its own workflow and access controls. Store only the customer data needed for the workflow. The core update uses Jira and existing ChangeLens sources. Linking Atlassian Customer Service Management data is a possible follow-up. Salesforce and HubSpot connections are outside this update.

### Team roadmap agreed on 24 November 2026

The first milestone follows one real Jira issue through a linked PR, a failing and then passing build, a human approval and a deployment check. Use the same issue and source records across the demo.

| Roadmap area | What the team plans to deliver |
|---|---|
| Two connected views | [Workspace and Diagram](#interactive-product-canvas) with one top-bar switch, shared feature tools and drafts, complete catalog coverage and a working floating panel on every feature node. |
| Release evidence | Bitbucket, Teamwork Graph, CI, Pact, consumer confirmations, readiness at the planned deploy time, decision-linked evidence changes, human approval and artifact verification. |
| Reviewer actions | Review-first workspace, clickable sticky notes, Confluence decisions and page changes, a grouped action inbox, exception reminders and operational reporting. |
| Connected tools | ChangeLens Assistant in Rovo, authorized ChangeLens MCP access, optional Forge LLM brief, three-way email workflow and optional CRM. |
| Release review additions | [All six additions](#six-additions-to-the-release-review-workflow), including service scorecards, environment lookup, customer journey test results and private-note access review. |
| Product experiments | [CI rehearsal and customer follow-up workflows](#release-rehearsals-and-customer-outcomes). Verify a narrow real scenario before expanding the rollout. |
| Validation and submission | Live QA on both Jira surfaces, independent team pilot, fresh judge install, public demo and verified bonus entries. |

| Work item | Starting point | Completion check |
|---|---|---|
| Bitbucket and Teamwork Graph | PR lookup exists. The previous Graph run returned an error or incomplete data. | Sync an authorized repository, verify OAuth, link a real PR and retrieve it through Graph. Show source and check time. Distinguish empty, partial and failed results and test restricted access. |
| CI evidence and consumer readiness | Pipeline, checklist and Pact workflows need a connected trial. | Follow a real failure to Blocked, a fix to fresh evidence on the new commit, and a missing report to Unknown. Open the original run and consumer result. |
| Approval and Release Passport | Local approval and artifact verification paths exist. End-to-end trial pending. | A separate reviewer approves build A. A deployment job rejects build B, accepts A and records the signed outcome. Save both verifier results. |
| ChangeLens Assistant in Rovo | The named agent has summarized Jira issues live. | Ask why two different releases need attention. Match each answer to accessible Jira, PR and test evidence. |
| ChangeLens MCP server | External client acceptance pending. | Discover and invoke the ChangeLens context tool from an authorized client. Repeat with restricted access. |
| Optional Forge LLM release brief | Implemented on-demand “Explain this release” action. | Identify what changed, the blocker and next owner from visible facts, with clickable sources. Check usage budget and admin upgrade requirements before enablement. Review and human approval work with AI disabled. |
| Decision-linked evidence changes | Snapshot comparison foundations exist. watched Jira changes now invalidate the evaluated snapshot. | Show approved versus current commit, consumer readiness and artifact digest. Trigger re-review on a relevant change and show unknown when a source cannot be checked. |
| Clickable release sticky notes | Proposed reviewer opening view. | Beside approval on desktop and immediately below on narrow screens, show a compact paper note with a tape detail, folded corner, level text and a warm, readable surface in each theme. Heading opens comparison. Inline commit, run and diff links open their exact sources with keyboard or pointer. Label automated updates and user-pinned reviewer notes separately. |
| Exception follow-up and operational analytics | Exception history and report baselines exist. | Notify the responsible owner once per expiry even after retries. Reconcile blocker, freshness and review-time trends against dated source records with sample size and coverage. |
| Review-first workspace and live QA | Project directory and CRM are visible in Jira. Daily-use and two-user checks remain. | Put issue, owner, blocker, source and next action on the opening screen. Keep all 47 features searchable and CRM separate. Align checkbox labels. Verify keyboard and both themes, drafts, comparisons, CRM access, notifications, Confluence publishing, private notes, rollback and canary. Track independent private-note security review. |
| Email correspondence | Intake exists; verified outbound correspondence and reply routing are implemented locally. | Run the three-step [real mailbox acceptance test](#email-and-jira-correspondence-roadmap). |
| Independent pilot and submission | Judge guide drafted; public links and pilot results pending. | Measure the same review task with the team's current process and ChangeLens. Record time, handoffs, mistakes and sample size. Verify a fresh install, publish a public demo under five minutes and complete Devpost for Apps for Software Teams. Include verified Rovo, MCP and Graph bonus evidence and a listing or review ticket if pursuing Marketplace. |

#### Selected additions for the software team pilot

- **Ask the affected teams** (implemented locally). From a candidate dependency, ask a named consumer owner a change-specific question. Attach the authorized reply and source reference to consumer readiness. Test one answered and one pending consumer. Keep human confirmation labeled separately from automated compatibility evidence.
- **Readiness at planned deployment time** (implemented locally). Let a reviewer choose the intended deployment time and see which currently passing checks have known expiry times before that instant. Show expiry, source and owner. Verify a check before and at expiry, and show Unknown where future validity cannot be established.

#### Interactive product canvas

The map directory has 68 named entries across eight parts and optional CRM. It includes 47 original features, CRM, shared feature sticky notes, 13 additional workflow entries, the optional Forge LLM release brief and five implemented rehearsal and follow-up workflows. Show delivery status at the feature level. The report shortcut opens the existing project report. Shared notes are Jira comments on a chosen issue and can reference a feature or a part. The recent changes panel shows visible note, evidence, checklist and Jira field activity for that issue.

Show all eight workflow parts and all 47 core features as named groups and individual nodes on a pan-and-zoom canvas with ChangeLens styling. Show optional CRM in its own connected group. A minimap and **Fit to view** return users to the overview.

Use compact feature nodes with visible connection ports and an easy-to-follow left-to-right path. Solid arrows show where a result is used. Dotted branches show sub-features and actions. Use the shared [Diagram visual specification](DESIGN.md#diagram-view) for the blush light canvas, gray dark-mode canvas, neumorphic buttons, frosted work panel and paper review notes. Keep the Workspace on its existing Jira visual system.

Keep one shared **Workspace / Diagram** switch in the top bar, in the same place in both views on both Jira surfaces. Indicate the active view and keep the switch visible while users scroll the Workspace, pan the Diagram or work in its floating panel. Both views expose the same features and actions for the current project or issue. Reuse the existing tools, permission checks, records and validation in both views. A save through either view updates the same Jira or ChangeLens record.

- In Diagram, every feature node expands its branches and opens a floating panel with the feature name, current issue or project, relevant details, and the actual tool. Clicking a sub-feature or action opens its form or focuses the matching control. Users can review, edit and save from the panel where permissions allow. Show the feature's read-only, setup or access state when an action is unavailable. Keep the selected node and its path in context as in the third mockup. Use a full-width bottom panel within narrow Jira layouts and return keyboard focus to the originating node on close.
- When switching views, keep the current issue or project, selected feature and action, and any unsaved inputs. Update the other view after a save. Restore each view's scroll position or canvas pan and zoom when returning. Preserve existing deep links to actions on the other Jira surface and provide a clear route when the required issue is missing.
- Acceptance example. Open an editable checklist in Diagram, change an input, switch to Workspace and verify the same input is present. Save in Workspace, return to Diagram and verify the same Jira record and selected feature. Repeat with a save from Diagram, in a narrow issue panel and with a permission-limited user.

- Generate coverage from the ChangeLens catalog and feature details. Include every part, feature, sub-feature, action, setting, and linked workflow relationship. Each has a named, searchable entry on the canvas, including items revealed by expanding a feature. Keep optional CRM and future roadmap additions represented, with their availability or delivery status.
- Verify the full map against the catalog and feature details. Every catalog entry must be reachable by search and its parent branch. Every connection must lead to its declared destination.
- Clicking a feature node expands its actions and settings in place and highlights its incoming and outgoing connections. Each action node opens its ChangeLens tool or accessible source record.
- Clicking a labeled connection explains what the upstream feature contributes to the downstream feature. Distinguish connections between features from branches that show actions belonging to a feature.
- Search by feature or action name, center the canvas on the match, and highlight its path. Make these controls usable by keyboard as well as pointer.
- Acceptance example. Search for **Email Reply**, follow its connection to **Consumer Readiness**, expand the consumer confirmation action, then follow the confirmation into **Release Readiness**. Each click should reveal the relevant relationship or open the matching tool.

#### Six additions to the release review workflow

All six additions are in scope. Link them through the Jira change, affected service, review evidence and release record. The customer journey gives reviewers a reason to inspect the dependency map. The map leads to evidence and owners. Changes to reviewed evidence create follow-up work. The deployment comparison closes the loop. Private notes support restricted coordination throughout.

| Feature | Main highlight | How it connects | Completion check |
|---|---|---|---|
| Interactive dependency map and service scorecards | Click an affected service to see its owner, linked PR, consumer confirmation and latest compatibility test. | Go from a customer journey step to the service and its evidence. Label discovered and team-confirmed relationships. | Click a service on a real change and open the original PR and test run. Show missing evidence and unknown relationship coverage. |
| Environment and deployed-build lookup | Compare the approved artifact with the digest recorded for staging or production. | Open from the approval or Release Passport and follow the comparison to the original deployment run. Use existing signed deployment records in the first version. | Show a match, a mismatch and an environment with no available deployment record. |
| Confluence change alert | Open a sticky note showing the reviewed and current page versions and the source diff. | Surface changes to linked Confluence material beside the approval. Route relevant changes to the reviewer for a decision. | Review v4, update the page to v5, and open the exact versions from the alert. Keep the prior review visible. |
| Customer journey map with test results | See which customer-facing step passed, failed or remains untested during release rehearsal. | Each step opens the responsible service on the dependency map and the exact CI run for the tested rollout sequence. | Follow a real test journey through two rollout orders and open the failing step and its source evidence. |
| Grouped reviewer action inbox | See one action for an evidenced shared blocker and open each affected Jira change. | Group work by the same verified evidence request or blocker source. Include the accountable owner, grouping reason and issue links. | Verify one shared blocker across multiple visible changes and keep unrelated or inaccessible issues out of the group. |
| Private-note access review | See expiry, revocation and access history for an existing one-time note. | Use a private note for restricted coordination on a change. Shared views and notifications expose only details the recipient is authorized to see. Release evidence keeps its own source and access trail. | With two authorized test users, verify access history, expiry, revocation and second-open behavior. Track independent security review. |

#### Release rehearsals and customer outcomes

| Idea | What to demonstrate |
|---|---|
| Test two changes together | In an isolated CI workspace, run base, A, B and A+B with the same suite. Link the exact commits and runs. Distinguish a combined test failure from a merge conflict or inconclusive result. |
| Replay a resolved incident | Run a sanitized reproduction against a known-bad build and a fixed build, then against the candidate. Link the original incident where authorized. Label a controlled rehearsal explicitly. |
| Rehearse rollout and rollback | Use two services and one customer journey to compare two deployment orders and a rollback. Show exact builds, test results and untested steps. Link verified artifacts to the Release Passport. |
| Rehearse a customer promise | Manually link one documented commitment to one repeatable check. Have a tester create and retain an invoice link, run the check across rollout steps and open the exact failing CI run. Rerun the same check after the fix. |
| Customer promise follow-up and outcome | Remind the account owner once a linked deployment is verified, let the owner review the update, and record any authorized reply as a customer-reported outcome. |

#### Pin Confluence decision

| Proposed workflow | Completion check |
|---|---|
| Pin a whiteboard decision | In Jira, select **Pin Confluence decision**, paste the board link, summarize the relevant decision and assign an owner. Preview the Jira-visible wording and recipients before sharing. The user explicitly selects what matters. Automatic detection of individual canvas edits is outside this plan. |
| Notify the reviewer | **Needs review** creates an Action Inbox item. An opted-in reviewer receives a short email linking to Jira. Respect current source access and keep restricted board text out of email. |
| Act on the sticky note | Show **Open whiteboard**, **View evidence** and **Mark reviewed** at the release decision. Record who reviewed it, when and with what outcome. A required check uses the recorded result; opening or acknowledging the note alone does not pass it. |
| Track a reviewed Confluence page | Save the reviewed page version with the issue. When a newer version is observed, show both versions and a link to inspect the change. Let the reviewer decide whether it affects release and retain the earlier record. |

#### Presentation direction

Target 100/100 across the five judging criteria. Use actual records and let judges reproduce the core decision from a fresh install. Team-selected opening quote: “Everything looks good on powerpoint , make a good prototype”. Follow immediately with the working prototype. Team-selected closing line: “competion is nothing, create your own monopoly so other come here !”

### Email and Jira correspondence roadmap

| Workflow | Current status | Live acceptance check |
|---|---|---|
| Email to Jira issue | Postmark intake, attachment handling and recovery implemented. Real mailbox verification pending. | Send one authorized email with an allowed attachment. Confirm the resulting Jira issue and attachment, then replay the same delivery and confirm there is still one issue. |
| Jira to reporter email | Implemented locally. Covers creation acknowledgements and explicitly customer-visible updates. | Confirm the reporter receives an acknowledgement with the new issue key and a subsequent published update in the same thread. Internal comments and release evidence stay internal. |
| Reporter reply to existing Jira issue | Implemented locally. Match the thread and verify the sender is authorized for the issue before writing a comment. | Reply to the acknowledgement and confirm one comment on the original issue. Replay the reply and check for duplicates. An unauthorized reply must leave the issue untouched. |

Run all three checks with the same real mailbox thread and Jira issue key. Exclude automated acknowledgements from inbound processing to prevent mail loops.

## Brand Commitments

The product name is ChangeLens. Use plain, restrained, task-oriented copy and established Jira terminology. The user supplied SaaSUI navigation, search, table, and integration references and screenshots showing neutral surfaces, pastel accents, compact density, and a clear list-to-detail relationship. Adapt the visual cues to the Jira context and ChangeLens workflows.

## Evidence on Hand

- Earlier test-site walkthroughs demonstrated Jira issue creation with owner, priority, and due date, subtask creation, duplicate lookup, issue history and linked work, test evidence and checklist comments, human hold decisions, project template reuse, Confluence page reading, automatic Jira intake, and assistant issue summaries.
- The clickable blueprint uses a labeled sample issue. The current local build includes category navigation, search, triage, review surfaces, draft recovery for change reports and checklists, and optional CRM on both Jira surfaces. See the verification status for live acceptance and remaining scope. Live Jira acceptance of the latest local changes is pending.
- Present actual source data with its access, freshness, coverage, and provenance. Examples belong only in explicitly labeled sample experiences. A team-reported result retains that label. Release authorization comes from the appropriate human and policy workflow.

## Product Principles

- Keep all 47 legacy features reachable across navigation and search as the catalog grows.
- Let a user answer what happened, what is blocking progress, and what action they can take next.
- Preserve Jira permissions and source provenance across views, links, and handoffs.
- Keep CRM optional and distinct, with customer-to-change links where useful.
- Preserve form state and decision context when moving between features.

## Accessibility & Inclusion

The workspace supports keyboard navigation, visible focus, compact and narrow layouts, and light and dark themes. Status, category, and relationship cues always have readable text. Jira permissions and unverified or unavailable states must remain understandable at every supported size.

CI driver, evidence import and customer follow-up instructions are in [Release rehearsals](docs/release-rehearsals.md).
