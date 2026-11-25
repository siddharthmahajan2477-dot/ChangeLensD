export function reminderBody(issueKey) {
  if (typeof issueKey !== 'string' || !/^[A-Z][A-Z0-9_]*-\d+$/.test(issueKey)) throw new Error('Invalid issue key.');
  return { subject: `ChangeLens: review ${issueKey}`, textBody: `Please review Jira issue ${issueKey}. Open Jira to see details and next actions.`, to: { assignee: true, reporter: false, watchers: false, voters: false } };
}
