import { featureDetails } from './feature-details.js';

// Project and issue destinations refer to actual controls mounted on each Jira surface.
export const categories = [
  { id: 'intake', title: 'Change intake and duplicate review', short: 'Intake', features: [
    ['Jira Change Reporting', 'change-report'],
    ['Automatic Jira Intake', 'intake-settings', 'intake-receipt'],
    ['Postmark Email Intake', 'connection-guide'],
    ['Mailbox Gateway Verification', 'connection-guide'],
    ['Email Attachment Uploads', 'email-recovery', 'jira-attachments'],
    ['Email Intake Recovery', 'email-recovery'],
    ['Cross-Channel Duplicate Review', 'change-report', 'duplicate-review'],
    ['Shared Change IDs', 'change-report', 'duplicate-review']
  ] },
  { id: 'work', title: 'Ownership and work tracking', short: 'Work tracking', features: [
    ['Service-Based Owner Assignment', 'workflow-settings'],
    ['Automatic Jira Subtasks', 'workflow-settings', 'subtask-tools'],
    ['Owner Acknowledgement', null, 'owner-acknowledgement'],
    ['Linked Work and Subtask Tracking', null, 'linked-work-tools'],
    ['Jira Change Timeline', null, 'jira-timeline'],
    ['Jira Attachment and External Link Viewer', null, 'issue-resources']
  ] },
  { id: 'evidence', title: 'Testing, evidence and dependency impact', short: 'Evidence and impact', features: [
    ['Project Checklist Templates', 'checklist-template', 'review-checklist'],
    ['Saved Review Checklists', null, 'review-checklist'],
    ['Team-Reported Test Evidence', null, 'test-evidence'],
    ['Evidence Freshness Checks', null, 'review-checklist'],
    ['Bitbucket Pipelines Test Evidence', 'release-setup', 'release-readiness'],
    ['Direct and Transitive npm Dependency Scanning', null, 'bitbucket-reader'],
    ['Consumer Impact Mapping', null, 'consumer-readiness'],
    ['Consumer Readiness', null, 'consumer-readiness'],
    ['Pact Consumer Compatibility', 'release-setup', 'release-readiness']
  ] },
  { id: 'integrations', title: 'Integrations and AI assistance', short: 'Integrations', features: [
    ['Bitbucket Cloud Pull Request Lookup', null, 'bitbucket-reader'],
    ['Automatic Bitbucket-to-Jira PR Linking', 'connection-guide', 'issue-resources'],
    ['Teamwork Graph Pull Request Lookup', null, 'teamwork-graph'],
    ['Confluence Page Reader', null, 'confluence-reader'],
    ['Confluence Proposals, Diffs, and Reviewer Approval', null, 'confluence-reader'],
    ['Rovo ChangeLens Assistant', 'connection-guide', 'connection-guide'],
    ['Atlassian MCP Tools', 'connection-guide', 'connection-guide']
  ] },
  { id: 'coordination', title: 'Reminders and reporting', short: 'Reminders and reports', features: [
    ['Personal Deadline Reminders', 'personal-reminders'],
    ['Reminder History and Retry', 'reminder-recovery'],
    ['Manual and Scheduled Escalation', 'personal-reminders', 'overdue-escalation'],
    ['Jira Activity Calendar', 'jira-activity'],
    ['Project Reports and Saved Baselines', 'project-report'],
    ['JSON Report Export', 'project-report']
  ] },
  { id: 'privacy', title: 'Private collaboration', short: 'Private notes', features: [
    ['One-Time Encrypted Private Notes', null, 'private-notes'],
    ['Private Note Expiry, Revocation, and Access History', null, 'private-notes']
  ] },
  { id: 'release', title: 'Release readiness and approval', short: 'Release review', features: [
    ['Guided Release Readiness Setup', 'release-setup'],
    ['Release Readiness Dashboard', null, 'release-readiness'],
    ['Release Approver Controls', 'workflow-settings', 'release-readiness'],
    ['Release Approval Snapshots', null, 'release-readiness'],
    ['Release Evidence Pack Export', null, 'release-readiness']
  ] },
  { id: 'deployment', title: 'Deployment and post-release verification', short: 'Deployment outcomes', features: [
    ['Artifact-Bound Release Passport', 'release-setup', 'release-readiness'],
    ['Pre-Deployment Passport Verification', 'connection-guide', 'release-readiness'],
    ['Signed Deployment and Rollback Records', null, 'post-release'],
    ['Argo Canary Verification', null, 'post-release']
  ] }
].map(category => ({
  ...category,
  features: category.features.map(([name, project = null, issue = null]) => {
    const destinations = { project, issue };
    const details = Object.entries(featureDetails[name] ?? {}).flatMap(([surface, entries]) =>
      entries.map(entry => {
        const { name, panel = destinations[surface] } = typeof entry === 'string' ? { name: entry } : entry;
        return { name, panel, surface };
      })
    );
    return { name, ...destinations, details };
  })
}));

export const featureCount = categories.reduce((sum, category) => sum + category.features.length, 0);

export function searchWords(value) {
  return String(value ?? '').toLowerCase().match(/[a-z\d]+/g) ?? [];
}

const searchAliases = [
  [/\bpr\b/g, 'pull request'],
  [/\bdeadline\b/g, 'due date'],
  [/\brestore\b/g, 'reload saved'],
  [/\brollback\b/g, 'deployment rollback'],
  [/\bbitbuket\b/g, 'bitbucket'],
  [/\bconflunce\b/g, 'confluence']
];

function searchAlternatives(query) {
  const text = String(query ?? '').toLowerCase();
  const expanded = searchAliases.reduce((value,[pattern,replacement]) => value.replace(pattern,replacement), text);
  return [searchWords(text), searchWords(expanded)];
}

export function filterCatalog(query, { includeDetails = true } = {}) {
  const alternatives = searchAlternatives(query);
  if (!alternatives[0].length) return categories;
  const matches = value => {
    const tokens = searchWords(value);
    return alternatives.some(terms => terms.every(term => tokens.some(token => token.startsWith(term))));
  };
  return categories.map(category => ({
    ...category,
    features: category.features.flatMap(feature => {
      const categoryText = `${category.title} ${category.short}`;
      const featureText = `${feature.name} ${categoryText}`;
      const nameMatches = matches(`${featureText} ${feature.project ? 'project' : ''} ${feature.issue ? 'issue' : ''}`);
      const matchedDetails = includeDetails ? feature.details.filter(detail =>
        matches(detail.name) || (!matches(`${featureText} ${detail.surface}`) &&
        matches(`${detail.name} ${featureText} ${detail.surface}`))
      ) : [];
      return nameMatches || matchedDetails.length ? [{ ...feature, nameMatches, matchedDetails }] : [];
    }).sort((first, second) => Number(second.nameMatches) - Number(first.nameMatches))
  })).filter(category => category.features.length);
}

export const panelGroups = {
  project: {
    intake: ['change-report', 'intake-settings', 'email-recovery', 'existing-issue-lookup'],
    work: ['recent-jira-work', 'workflow-settings'],
    evidence: ['checklist-template'],
    integrations: ['connection-guide'],
    coordination: ['personal-reminders', 'reminder-recovery', 'jira-activity', 'project-report'],
    privacy: [],
    release: ['release-setup'],
    deployment: []
  },
  issue: {
    intake: ['intake-receipt', 'duplicate-review'],
    work: ['linked-work-tools', 'owner-acknowledgement', 'subtask-tools', 'jira-link-discovery', 'jira-timeline', 'issue-resources', 'jira-attachments'],
    evidence: ['review-checklist', 'test-evidence', 'recent-test-reports', 'consumer-readiness'],
    integrations: ['bitbucket-reader', 'teamwork-graph', 'confluence-reader', 'connection-guide'],
    coordination: ['issue-notification', 'overdue-escalation'],
    privacy: ['private-notes'],
    release: ['release-readiness', 'human-release-decision'],
    deployment: ['post-release']
  }
};
const catalogWords = new Set(categories.flatMap(category => [
  ...searchWords(category.title),
  ...category.features.flatMap(feature => [feature.name, ...feature.details.map(detail => detail.name)].flatMap(searchWords))
]).filter(word => word.length >= 3));

function isOneEdit(first, second) {
  if (Math.abs(first.length - second.length) > 1) return false;
  const mismatches = [];
  if (first.length === second.length) {
    for (let i = 0; i < first.length; i++) if (first[i] !== second[i]) mismatches.push(i);
    if (mismatches.length !== 2) return mismatches.length === 1;
    const [a, b] = mismatches;
    return b === a + 1 && first[a] === second[b] && first[b] === second[a];
  }
  const [long, short] = first.length > second.length ? [first, second] : [second, first];
  let index = 0;
  while (index < short.length && long[index] === short[index]) index++;
  return long.slice(index + 1) === short.slice(index);
}

export function suggestCatalogQuery(value, options) {
  const terms = searchWords(value);
  if (!terms.length || terms.length > 8) return null;
  for (const [index, term] of terms.entries()) {
    if (term.length < 3 || [...catalogWords].some(word => word.startsWith(term))) continue;
    for (const candidate of catalogWords) {
      if (!isOneEdit(term, candidate)) continue;
      const adjusted = terms.map((word, position) => position === index ? candidate : word).join(' ');
      if (filterCatalog(adjusted, options).length) return adjusted;
    }
  }
  return null;
}
