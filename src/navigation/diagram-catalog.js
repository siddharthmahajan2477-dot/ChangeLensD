import { featureStatus } from '../config/feature-status.js';
import { categories } from './catalog.js';
import { workflowParts, sharedParts } from './connections.js';

const additions = {
  intake: ['Jira-to-reporter email', 'Email replies to existing Jira issues'],
  work: ['Grouped reviewer action inbox'],
  evidence: ['Ask affected teams', 'Interactive dependency map and service scorecards', 'Customer journey map with test results', 'Test two changes together', 'Replay a resolved incident'],
  release: ['Readiness at planned deployment time', 'Decision-linked evidence re-review', 'Rehearse a customer promise'],
  deployment: ['Environment and deployed-build lookup', 'Rehearse rollout and rollback'],
  integrations: ['Pin a Confluence whiteboard decision', 'Confluence page-change alerts', 'Forge LLM release brief'],
  coordination: ['Exception expiry follow-up', 'Operational analytics'],
  privacy: ['Shared feature sticky notes'],
  crm: ['Customer promise follow-up and outcome']
};
export const stickyFeature = 'Shared feature sticky notes';
export const mapParts = [...workflowParts, ...sharedParts, 'crm'].map(id => {
  const group = categories.find(item => item.id === id) ?? { short: 'Customer relationships', features: [{ name: 'Optional CRM' }] };
  const existing = group.features.map(feature => ({ ...feature, status: featureStatus[feature.name] }));
  const extra = additions[id].map(name => ({ name, status: featureStatus[name] }));
  return { id, title: group.short, features: [...existing, ...extra] };
});
export const mapFeatures = new Map(mapParts.flatMap(part => part.features.map(feature => [feature.name, { ...feature, part }])));
