import test from 'node:test';
import assert from 'node:assert/strict';
import { categories, featureCount, filterCatalog, panelGroups, suggestCatalogQuery } from '../src/navigation/catalog.js';

test('catalog suggests corrections with at most one edit per misspelled term', () => {
  assert.equal(suggestCatalogQuery('Bitbuckte'), 'bitbucket');
  assert.equal(suggestCatalogQuery('Bitbucket'), null);
  assert.equal(suggestCatalogQuery('unlikely-placeholder-query'), null);
});

test('all 47 feature names are unique and have a destination in one of the two workspaces', () => {
  const all = categories.flatMap(category => category.features);
  assert.equal(categories.length, 8);
  assert.equal(featureCount, 47);
  assert.equal(new Set(all.map(feature => feature.name)).size, 47);
  const panels = Object.fromEntries(Object.entries(panelGroups).map(([surface, groups]) => [
    surface, new Set(Object.values(groups).flat())
  ]));
  for (const feature of all) {
    assert.ok(feature.project || feature.issue, feature.name);
    for (const surface of ['project', 'issue']) {
      if (feature[surface]) assert.ok(panels[surface].has(feature[surface]), `${surface}: ${feature.name}`);
    }
  }
});

test('catalog search matches across category and surface and preserves cross-surface labels', () => {
  assert.equal(filterCatalog('').flatMap(category => category.features).length, 47);
  const notes = filterCatalog('PRIVATE notes').flatMap(category => category.features);
  assert.equal(notes.length, 2);
  assert.ok(notes.every(feature => feature.issue === 'private-notes' && !feature.project));
  assert.equal(filterCatalog('Pact').flatMap(category => category.features)[0].issue, 'release-readiness');
  assert.equal(filterCatalog('does not exist').length, 0);
});

test('all 47 features have searchable details with valid Jira destinations', () => {
  const all = categories.flatMap(category => category.features);
  const panels = Object.fromEntries(Object.entries(panelGroups).map(([surface, groups]) => [
    surface, new Set(Object.values(groups).flat())
  ]));
  for (const feature of all) {
    assert.ok(feature.details.length, feature.name);
    const entries = new Set();
    for (const detail of feature.details) {
      assert.ok(panels[detail.surface]?.has(detail.panel), `${feature.name}: ${detail.name}`);
      const key = `${detail.surface} ${detail.name}`;
      assert.ok(!entries.has(key), key);
      entries.add(key);
    }
  }
});

test('detail results retain their parent name, Jira surface, and destination', () => {
  const cases = [
    ['revoke note', 'Private Note Expiry, Revocation, and Access History', 'Revoke note', 'issue', 'private-notes'],
    ['confluence approve diff', 'Confluence Proposals, Diffs, and Reviewer Approval', 'Approve this diff', 'issue', 'confluence-reader'],
    ['maximum evidence age', 'Evidence Freshness Checks', 'Maximum evidence age (hours)', 'project', 'release-setup'],
    ['refresh attachments', 'Jira Attachment and External Link Viewer', 'Refresh attachments', 'issue', 'jira-attachments'],
    ['retry once', 'Reminder History and Retry', 'Retry once', 'project', 'reminder-recovery']
  ];
  for (const [query, parent, name, surface, panel] of cases) {
    const results = filterCatalog(query).flatMap(category => category.features);
    const feature = results.find(result => result.name === parent);
    assert.ok(feature, query);
    assert.ok(feature.matchedDetails.some(detail => detail.name === name && detail.surface === surface && detail.panel === panel), query);
  }
});

test('feature-only mode hides detail-only matches and keeps feature browsing', () => {
  const featureOnly = { includeDetails: false };
  assert.deepEqual(filterCatalog('retry once', featureOnly), []);
  assert.ok(filterCatalog('Pact', featureOnly).flatMap(category => category.features)
    .some(feature => feature.name === 'Pact Consumer Compatibility' && feature.matchedDetails.length === 0));
  assert.equal(filterCatalog('', featureOnly).flatMap(category => category.features).length, 47);
});

test('all feature connections refer to catalog entries and cover all eight parts', async () => {
  const { relatedFeatures, sharedParts, workflowParts } = await import('../src/navigation/connections.js');
  const features = new Map(categories.flatMap(category => category.features.map(feature => [feature.name, category.id])));
  assert.deepEqual(new Set([...workflowParts, ...sharedParts]), new Set(categories.map(category => category.id)));
  for (const [name] of features) {
    const related = relatedFeatures(name);
    assert.ok(related.length, name);
    for (const { title, reason } of related) {
      assert.ok(features.has(title), title);
      assert.notEqual(title, name);
      assert.ok(reason.trim());
    }
  }
  assert.ok(relatedFeatures('Consumer Readiness').some(({ title }) => title === 'Pact Consumer Compatibility'));
  assert.ok(relatedFeatures('Pact Consumer Compatibility').some(({ title }) => title === 'Release Readiness Dashboard'));
});

test('aliases preserve feature search and find matching actions across Jira surfaces', () => {
  const results = query => filterCatalog(query).flatMap(category => category.features);
  assert.ok(results('deadline').some(feature => feature.name === 'Personal Deadline Reminders'));
  assert.ok(results('deadline').some(feature => feature.matchedDetails.some(detail => detail.name === 'Due date (optional)')));
  assert.ok(results('restore checklist').some(feature => feature.matchedDetails.some(detail => detail.name === 'Reload saved checklist')));
  assert.ok(results('Bitbuket').some(feature => feature.name === 'Bitbucket Cloud Pull Request Lookup'));
});
