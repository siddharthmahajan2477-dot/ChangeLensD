const flows = [
  ['Jira Change Reporting', 'Cross-Channel Duplicate Review', 'Check whether the change was already reported'],
  ['Postmark Email Intake', 'Mailbox Gateway Verification', 'Check the mailbox route and sender verification'],
  ['Postmark Email Intake', 'Email Intake Recovery', 'Review incomplete email receipts'],
  ['Email Intake Recovery', 'Email Attachment Uploads', 'Check attachment recovery'],
  ['Automatic Jira Intake', 'Shared Change IDs', 'Review a shared identifier across intake channels'],
  ['Shared Change IDs', 'Cross-Channel Duplicate Review', 'Review reports sharing the change ID'],
  ['Service-Based Owner Assignment', 'Owner Acknowledgement', 'Check whether the assigned owner acknowledged the change'],
  ['Service-Based Owner Assignment', 'Automatic Jira Subtasks', 'Configure follow-up work for the same service rule'],
  ['Automatic Jira Subtasks', 'Linked Work and Subtask Tracking', 'Track the work under its parent issue'],
  ['Linked Work and Subtask Tracking', 'Consumer Impact Mapping', 'Review linked issues for consumer impact'],
  ['Jira Change Timeline', 'Jira Attachment and External Link Viewer', 'Inspect additional issue sources'],
  ['Project Checklist Templates', 'Saved Review Checklists', 'Apply the project checks to an issue'],
  ['Team-Reported Test Evidence', 'Saved Review Checklists', 'Reference a report from a checklist item'],
  ['Saved Review Checklists', 'Evidence Freshness Checks', 'Check whether evidence still applies to the target'],
  ['Evidence Freshness Checks', 'Release Readiness Dashboard', 'Review evidence freshness before approval'],
  ['Bitbucket Pipelines Test Evidence', 'Release Readiness Dashboard', 'Review CI evidence for the release'],
  ['Direct and Transitive npm Dependency Scanning', 'Consumer Impact Mapping', 'Review Jira consumer mappings alongside package dependencies'],
  ['Consumer Impact Mapping', 'Consumer Readiness', 'Review readiness for confirmed consumers'],
  ['Consumer Readiness', 'Pact Consumer Compatibility', 'Check contract compatibility for affected consumers'],
  ['Pact Consumer Compatibility', 'Release Readiness Dashboard', 'Review contract results before making a release decision'],
  ['Bitbucket Cloud Pull Request Lookup', 'Automatic Bitbucket-to-Jira PR Linking', 'Review how the PR is linked to Jira'],
  ['Teamwork Graph Pull Request Lookup', 'Bitbucket Cloud Pull Request Lookup', 'Look up the source pull request directly'],
  ['Automatic Bitbucket-to-Jira PR Linking', 'Jira Attachment and External Link Viewer', 'Find linked pull requests on the Jira issue'],
  ['Confluence Page Reader', 'Confluence Proposals, Diffs, and Reviewer Approval', 'Propose and review an update to the page'],
  ['Rovo ChangeLens Assistant', 'Linked Work and Subtask Tracking', 'Open Jira linked work for the issue being summarized'],
  ['Atlassian MCP Tools', 'Linked Work and Subtask Tracking', 'Open the issue context available to the connected tool'],
  ['Personal Deadline Reminders', 'Reminder History and Retry', 'Check recent reminder attempts'],
  ['Personal Deadline Reminders', 'Manual and Scheduled Escalation', 'Review escalation for overdue work'],
  ['Jira Activity Calendar', 'Project Reports and Saved Baselines', 'Compare project activity with report counts'],
  ['Project Reports and Saved Baselines', 'JSON Report Export', 'Export the loaded report'],
  ['One-Time Encrypted Private Notes', 'Private Note Expiry, Revocation, and Access History', 'Manage the note lifecycle'],
  ['Guided Release Readiness Setup', 'Release Readiness Dashboard', 'Review an issue with the project release policy applied'],
  ['Release Readiness Dashboard', 'Release Approval Snapshots', 'Review or record the approval snapshot'],
  ['Release Approver Controls', 'Release Approval Snapshots', 'Review which approver can record a decision'],
  ['Release Approval Snapshots', 'Release Evidence Pack Export', 'Export the approval evidence'],
  ['Release Approval Snapshots', 'Artifact-Bound Release Passport', 'Issue a passport for the approved artifact'],
  ['Artifact-Bound Release Passport', 'Pre-Deployment Passport Verification', 'Verify the passport against the deployment artifact'],
  ['Pre-Deployment Passport Verification', 'Signed Deployment and Rollback Records', 'Inspect signed records after deployment'],
  ['Signed Deployment and Rollback Records', 'Argo Canary Verification', 'Inspect rollout verification alongside signed outcomes']
];

export const workflowParts = ['intake', 'work', 'evidence', 'release', 'deployment'];
export const sharedParts = ['integrations', 'coordination', 'privacy'];

export function relatedFeatures(name) {
  const outgoing = flows.filter(([from]) => from === name).map(([, title, reason]) => ({ title, reason }));
  const incoming = flows.filter(([, to]) => to === name).map(([title]) => ({ title, reason: 'Open the preceding workflow feature' }));
  return [...outgoing, ...incoming];
}
