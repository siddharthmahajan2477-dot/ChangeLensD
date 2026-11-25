// Search only product capabilities and control labels. Issue data, notes, form
// values and provider responses never become search entries.
export const featureDetails = {
  'Jira Change Reporting': {
    project: ['New change report', { name: 'Find work item', panel: 'existing-issue-lookup' }, { name: 'Jira work item key', panel: 'existing-issue-lookup' }, 'Issue type', 'Change summary', 'Affected service', 'Reason and context', 'Due date (optional)', 'Priority', 'Find an owner by name', 'Search owners', 'Owner', 'Evidence references (optional)', 'Create Jira issue']
  },
  'Automatic Jira Intake': {
    project: ['Enable automatic intake for selected issue types', 'Save intake setting'],
    issue: ['Check intake record', 'Intake receipt status']
  },
  'Postmark Email Intake': {
    project: ['Postmark webhook setup', 'Inbound email routing']
  },
  'Mailbox Gateway Verification': {
    project: ['Sender verification', 'Mailbox routing verification']
  },
  'Email Attachment Uploads': {
    project: ['Attachment upload recovery'],
    issue: ['View uploaded email attachments']
  },
  'Email Intake Recovery': {
    project: ['Check email receipts', 'Review incomplete issue creation']
  },
  'Cross-Channel Duplicate Review': {
    project: ['Check recent work for matching summary', 'Create a separate issue'],
    issue: ['Check recent Jira issues', 'Review possible duplicates']
  },
  'Shared Change IDs': {
    project: ['Cross-channel change ID (optional)'],
    issue: ['Review shared change ID']
  },
  'Service-Based Owner Assignment': {
    project: ['Add service rule', 'Affected service', 'Default owner Jira account ID (optional)', 'Save workflow settings', 'Remove rule']
  },
  'Automatic Jira Subtasks': {
    project: ['Jira subtask type', 'Automatic subtasks (up to three, one per line)'],
    issue: ['Create subtask', 'Subtask type', 'Action summary', 'Search for an owner', 'Search owners', 'Due date (optional)', 'Load subtask tracking']
  },
  'Owner Acknowledgement': {
    issue: ['Acknowledge ownership', 'Check acknowledgement']
  },
  'Linked Work and Subtask Tracking': {
    project: [{ name: 'Refresh work items', panel: 'recent-jira-work' }],
    issue: ['Refresh linked work', { name: 'Discover linked work', panel: 'jira-link-discovery' }, { name: 'Load subtask tracking', panel: 'subtask-tools' }]
  },
  'Jira Change Timeline': {
    issue: ['Refresh timeline', 'Field changes and previous values']
  },
  'Jira Attachment and External Link Viewer': {
    issue: ['Refresh external links', { name: 'Refresh attachments', panel: 'jira-attachments' }]
  },
  'Project Checklist Templates': {
    project: ['Check names', 'Save project template'],
    issue: ['Add project template checks']
  },
  'Saved Review Checklists': {
    issue: ['Reload saved checklist', 'Add check', 'Remove check', 'Check name', 'Result', 'Evidence reference', 'Release target revision (optional)', 'Release target environment (optional)', 'Tested revision (optional)', 'Tested environment (optional)', 'Save checklist snapshot', 'Request evidence for multiple checks', 'Post evidence request in Jira']
  },
  'Team-Reported Test Evidence': {
    issue: ['Test name', 'Result', 'Evidence reference (optional)', 'Notes (optional)', 'Tested code revision (optional)', 'Test environment (optional)', 'Save report as Jira comment', { name: 'Refresh reports', panel: 'recent-test-reports' }]
  },
  'Evidence Freshness Checks': {
    project: [{ name: 'Maximum evidence age (hours)', panel: 'release-setup' }],
    issue: ['Review checklist evidence', { name: 'Check release evidence freshness', panel: 'release-readiness' }]
  },
  'Bitbucket Pipelines Test Evidence': {
    project: ['Required CI test step name', 'Minimum passing tests', 'Custom pipeline for this environment', 'Configuration source reported by a trusted repository run'],
    issue: ['Bitbucket pipeline UUID', 'Bitbucket step UUID', 'Open Bitbucket run']
  },
  'Direct and Transitive npm Dependency Scanning': {
    issue: ['Full commit SHA', 'Declared npm dependencies', 'Transitive npm dependencies', 'Read package.json']
  },
  'Consumer Impact Mapping': {
    issue: ['Review dependency impact', 'Confirmed consumer', 'Not affected', 'Pact participant name for this consumer (optional)', 'Save impact decision']
  },
  'Consumer Readiness': {
    issue: ['Load linked candidates', 'Review consumer owner, target and readiness']
  },
  'Pact Consumer Compatibility': {
    project: ['Pact compatibility mode', 'Pact Broker environment name'],
    issue: ['Open Pact verification', 'Review consumer compatibility']
  },
  'Bitbucket Cloud Pull Request Lookup': {
    issue: ['Look up', 'Pull request number', 'Load Bitbucket context', 'Repository slug', 'Workspace slug']
  },
  'Automatic Bitbucket-to-Jira PR Linking': {
    project: ['Bitbucket webhook setup', 'Match Jira issue key in a PR title or branch'],
    issue: ['Review linked pull requests in external links']
  },
  'Teamwork Graph Pull Request Lookup': {
    issue: ['Load linked pull requests']
  },
  'Confluence Page Reader': {
    issue: ['Confluence page ID', 'Read page', 'View page storage markup']
  },
  'Confluence Proposals, Diffs, and Reviewer Approval': {
    issue: ['Update text', 'Reviewer Jira account ID', 'Preview update', 'Save proposal', 'Saved proposal ID', 'Load proposal', 'Approve this diff', 'Publish approved update']
  },
  'Rovo ChangeLens Assistant': {
    project: ['Find ChangeLens Assistant in Ask Rovo', 'Summarize a Jira issue with linked work'],
    issue: ['Find ChangeLens Assistant in Ask Rovo']
  },
  'Atlassian MCP Tools': {
    project: ['Find ChangeLens Context in an Atlassian MCP client'],
    issue: ['Find ChangeLens Context in an Atlassian MCP client']
  },
  'Personal Deadline Reminders': {
    project: ['Enable reminders for me', 'Time zone', 'Remind from this many days before the due date', 'Save my reminder settings'],
    issue: [{ name: 'Request Jira email to current assignee', panel: 'issue-notification' }]
  },
  'Reminder History and Retry': {
    project: ['Check my attempts', 'Retry once']
  },
  'Manual and Scheduled Escalation': {
    project: ['Automatically notify this project approver after 3 overdue days (optional Jira account ID)'],
    issue: ['Approver Jira account ID', 'I want Jira to email this approver', 'Request escalation email']
  },
  'Jira Activity Calendar': {
    project: ['Load activity', 'Select a date to see its Jira work items']
  },
  'Project Reports and Saved Baselines': {
    project: ['Load project report', 'Capture and save a baseline', 'Compare counts since baseline', 'Review blocked checklists and overdue work']
  },
  'JSON Report Export': {
    project: ['Show export', 'Report JSON']
  },
  'One-Time Encrypted Private Notes': {
    issue: ['Recipient Jira account ID', 'Note text', 'Create private note', 'Note code', 'Private note key', 'Open note', 'Clear from view']
  },
  'Private Note Expiry, Revocation, and Access History': {
    issue: ['Expires after', 'Revoke note', 'Show access history']
  },
  'Guided Release Readiness Setup': {
    project: ['Bitbucket workspace slug', 'Repository slug', 'Bitbucket repository UUID', 'Release branch', 'Release environment', 'Require a review for every direct Jira link', 'Save release policy', 'Test Bitbucket connection']
  },
  'Release Readiness Dashboard': {
    issue: ['Full commit SHA', 'Save release target', 'Load release readiness', 'Review release status', 'Print release review']
  },
  'Release Approver Controls': {
    project: ['Release approver Jira account IDs (one per line)', 'Save workflow settings'],
    issue: ['Human release decision', 'Decision', 'Reason', 'Record decision', 'Rollback plans and review records',
      'Save operational review as Jira comment', 'Load operational review history'].map(name => ({ name, panel: 'human-release-decision' }))
  },
  'Release Approval Snapshots': {
    issue: ['Approve this snapshot', 'Download my approval records']
  },
  'Release Evidence Pack Export': {
    issue: ['Download my approval records', 'Release evidence pack JSON']
  },
  'Artifact-Bound Release Passport': {
    project: ['Require an artifact-bound Release Passport', 'Build signing public key'],
    issue: ['Artifact digest (sha256:…)', 'Issue signed Release Passport']
  },
  'Pre-Deployment Passport Verification': {
    project: ['Verify passport against the deployment artifact'],
    issue: ['View signed Release Passport']
  },
  'Signed Deployment and Rollback Records': {
    project: [{ name: 'Deployment signing public key', panel: 'release-setup' }],
    issue: ['Load deployment and rollout outcomes', 'Review signed rollback records']
  },
  'Argo Canary Verification': {
    project: [{ name: 'Rollout signing public key', panel: 'release-setup' }],
    issue: ['Load deployment and rollout outcomes', 'Open controller run', 'Review canary analysis']
  }
};
