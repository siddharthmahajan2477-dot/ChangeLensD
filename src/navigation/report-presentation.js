const notices = {
  workspace: {
    footer: 'Authorized reviewers are responsible for final release decisions.',
    notice: ['Report scope and responsibility',
      'This snapshot covers Jira evidence available to the current user at the recorded check time.',
      'Review current source evidence and missing records before deciding whether to approve the release.']
  },
  cloud: {
    footer: 'Final cloud verification is the responsibility of the authorized operator.',
    notice: ['Cloud verification responsibility',
      'Signed receipts describe outcomes reported by the authorized controller. Live checks and operator confirmations have separate sources and timestamps.',
      'The operator verifies the current environment in the cloud console and owns deployment, rollback and recovery decisions.']
  },
  ai: {
    footer: 'The organization is responsible for AI permissions and review of action results.',
    notice: ['AI authorization and responsibility',
      'Your organization decides which actions the connected AI can request. ChangeLens checks Jira permissions and project policy before executing an action.',
      'Review the exact action before approval and verify the linked result. A draft or an unconfirmed attempt has no verified posted result.',
      'This report includes action metadata for the current operator and issue. Prompts, draft bodies, credentials and private notes are excluded.']
  }
};

export function reportPresentation(kind, overrides = {}) {
  return { logoUrl:'./changelens-logo.png', ...notices[kind], ...overrides };
}

const privateFields = new Set(['draft','draftbody','prompt','rawprompt','systemprompt','token','apikey','accesstoken',
  'refreshtoken','privatekey','clientsecret','password','credentials','privatenote','privatenotes','buildattestation','passport']);
export const reportPrivateField = key => privateFields.has(key.toLowerCase().replaceAll(/[^a-z]/g,''));
