# AI Connections and report sharing

The Jira **AI Connections** block shows the installation's Forge MCP endpoint, client setup, project policy, and the current user's Jira comment actions for the selected issue. Connect with Atlassian OAuth. API-key authentication for this app endpoint is not offered.

1. A site administrator enables the app's tools in Atlassian Administration under **Connected apps**. Copy the app endpoint from ChangeLens and add it as a remote server in the client. Sign in to the intended Jira site.
2. A Jira project administrator selects the read and comment policies. Reads can respond to client requests automatically or stay manual in Jira. Comment mode defaults to manual. **Approval required** enables MCP drafting and preserves Jira-side confirmation.
3. Ask the external client to read a Jira issue, then explicitly ask it to prepare a draft comment. The action returns the draft ID and an issue link. In **AI Connections → Your Jira comment drafts**, expand the draft, review the exact plain text, then choose **Approve draft → Confirm and post comment**.
4. Request the same issue and draft ID with **Read Jira comment draft status** in the connected AI client. The tool returns the actual comment link after Jira confirms the write. A response lost in transit remains unconfirmed for manual review. ChangeLens prevents a blind repeat of the approved write.

Draft text is visible to the requesting Jira account while pending and expires after one day. Approved comment bodies leave draft storage. Reports operate on action metadata for the current account and issue. A prepared draft, confirmed comment, failure and an unconfirmed attempt have different statuses. The chart counts confirmed Jira comments using the requested period. One comment draft is one action record.

Before release, verify OAuth and the read, draft, approve and status path on the test installation in Codex. Verify Claude Code and Gemini CLI separately using their saved connection. The embedded ChangeLens assistant reads existing release evidence. It does not publish comments or run cloud operations.

[Atlassian Forge MCP setup](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/) · [Jira comment API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-comments/#api-rest-api-3-issue-issueidorkey-comment-post)
