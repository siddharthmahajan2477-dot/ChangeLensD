# Change review workflows

## Duplicate review

The ChangeLens form checks up to 100 recent visible project issues for the same summary after trimming, collapsing whitespace and ignoring case. Existing matches prompt the reporter before creating a separate issue. Issues created by native Jira and email are included in that search. The automatic check for newly created issues uses the opt-in intake setting and its issue types. The issue panel searches again with the viewer’s Jira access, so private matches are never listed to someone who cannot browse them.

Matching summaries are review candidates. Results depend on Jira indexing, visibility and the search cap. A form submission after review can still race with another creation. Source labels help identify email and form-created issues where available.

The saved project index extends matching beyond the recent Jira search. It indexes normalized summaries and optional shared change IDs for new form and email issues, plus native Jira issues covered by automatic intake. Use the form's Change ID field, the email intake header, or the native Jira label `cl-change-<id>`. ChangeLens rechecks indexed candidates with the viewer's Jira access and the issue's current project and metadata. Existing issues are not backfilled. Lookups are bounded and can miss older entries for a heavily reused identifier.

## Dependency impact and reporting

Project approvers can confirm, dismiss or clear consumer candidates on directly linked issues. Confirmations are recorded with an account and timestamp, and cease to appear if the Jira link disappears. Bitbucket's transitive scan reads npm v2/v3 lockfiles at pinned commits, resolves installed package paths and reports unresolved dependencies and scan limits. Package dependencies are separate from the reviewed Jira service relationships.

Personal report baselines are saved per account and project. The app stores only observed counts and coverage, so access changes and partial reports can affect comparisons. Scheduled escalation is opt-in under personal reminders, uses the user's timezone, requires a configured approver, and attempts one notification per issue, due date and approver starting on the third overdue day. The worker checks at most ten issues per subscription scan. Jira queue acceptance is the strongest delivery status available.

## Confluence proposals

Configure at least one project approver who is different from the author. In the ChangeLens issue panel, open a published Confluence page and draft an append-only update. Save the proposal with the reviewer’s Jira account ID. Share the proposal ID with them separately. The reviewer opens the same issue and loads the proposal ID, reviews the additions and approves the saved diff.

The author or reviewer can publish after approval if they have Confluence edit access. Both need access to the Jira issue and the page. A page revision change invalidates the proposal, so reload the page and create a new proposal. Ask collaborators to save active drafts before publishing. Confluence can reconcile open drafts against published content. If publication is uncertain, inspect the Confluence page before making a new proposal.

Proposal contents are stored in Forge encrypted storage. Proposals expire after 14 days.

- [Confluence page update API](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/#api-pages-id-put)
