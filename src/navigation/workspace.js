import { featureStatus, featuredStatus, featureStatusLabels } from '../config/feature-status.js';
import { incidentProofLabel } from '../release/proof-status.js';
import { checkTitle } from './display-values.js';
import { mountDemoSample } from './demo-sample.js';
import { mountConnectionStatus } from './connection-status.js';
import { categories, featureCount, filterCatalog, panelGroups, searchWords, suggestCatalogQuery } from './catalog.js';
import { makeWorkspaceOverview } from './overview.js';
import { mountWorkHome } from './work-home.js';
import { mountChangeStatusSummary, mountProjectStatusSummary } from './change-status-summary.js';
import { mountDailyChanges } from './daily-changes.js';
import { mountDiagram } from './diagram.js';
import { mapFeatures } from './diagram-catalog.js';
import { mountCrm } from '../crm/ui.js';
import { relatedFeatures, sharedParts, workflowParts } from './connections.js';

const featureCatalog = new Map(categories.flatMap(category =>
  category.features.map(feature => [feature.name, { ...feature, category }])
));

function readPreferences(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '{}');
    const validNames = list => Array.isArray(list) ? list.filter(name => featureCatalog.has(name)).slice(0, 47) : [];
    return { pinned: validNames(parsed.pinned), recent: validNames(parsed.recent).slice(0, 5), compact: parsed.compact === true };
  } catch {
    return { pinned: [], recent: [], compact: false };
  }
}



function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function action(title, callback, className) {
  const button = element('button', title, className);
  button.type = 'button';
  button.addEventListener('click', callback);
  return button;
}

export function wrapRange(id, first, last) {
  if (!first || !last || first.parentElement !== last.parentElement) return null;
  const nodes = [];
  for (let next = first; next; next = next.nextElementSibling) {
    nodes.push(next);
    if (next === last) break;
  }
  if (nodes.at(-1) !== last) return null;
  const card = element('section');
  card.id = id;
  first.before(card);
  card.append(...nodes);
  return card;
}

export function mountConnectionGuide(main) {
  const card = element('section');
  card.id = 'connection-guide';
  card.append(element('h2', 'Connected apps and tools'));
  const instructions = [
    ['Postmark Email Intake', 'A project administrator configures a Postmark webhook, sender verification and attachment handling. Use Email intake recovery on the project page to check delivery receipts.'],
    ['Rovo ChangeLens Assistant', 'Open Ask Rovo and select ChangeLens Assistant to look up Jira issue context.'],
    ['Atlassian MCP Tools', 'Use your approved Atlassian MCP client and look for ChangeLens Context. Your administrator controls availability.'],
    ['Automatic Bitbucket-to-Jira PR Linking', 'A configured Bitbucket webhook links a PR when its title or branch contains a Jira issue key. Open the issue’s external links to see it.'],
    ['Pre-Deployment Passport Verification', 'After approval, issue a passport from Release Readiness. The deployment job verifies it against the actual artifact before proceeding.']
  ];
  for (const [title, description] of instructions) card.append(element('h3', title), element('p', description));
  main.append(card);
}

function normalizeLabel(value) {
  return searchWords(value).join(' ');
}

function findControl(panel, title) {
  const searchLabel = normalizeLabel(title);
  for (const node of panel.querySelectorAll('button, label, option, summary, h2, h3, [aria-label]')) {
    const labelText = node.tagName === 'LABEL'
      ? [...node.childNodes].filter(child => child.nodeType === 3 || child.tagName === 'SPAN')
        .map(child => child.textContent).join(' ')
      : (node.getAttribute('aria-label') || node.textContent);
    if (normalizeLabel(labelText) !== searchLabel) continue;
    const target = node.tagName === 'OPTION' ? node.closest('select') : (node.control || node);
    if (!target.disabled && !target.closest('[hidden]')) return target;
  }
  return null;
}

function jump(target, detailName) {
  const control = detailName ? findControl(target, detailName) : null;
  const destination = control || target.querySelector('h2,h3') || target;
  // Open native disclosure sections to expose the matched control without triggering its action.
  for (let parent = destination.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (parent.tagName === 'DETAILS') parent.open = true;
  }
  if (destination.tabIndex < 0) destination.tabIndex = -1;
  destination.focus({ preventScroll: true });
  destination.scrollIntoView({ block: 'start' });
}

export async function mountThemedWorkspace(themeReady, options) {
  try {
    await themeReady;
    mountFeatureWorkspace(options);
  } finally {
    options.main.hidden = false;
    document.querySelector('#workspace-loading')?.remove();
  }
}

export function mountFeatureWorkspace({ main, surface, otherSurface, getContext, invoke, openIssue, openSource, getShareLink, getInitialFeature }) {
  const dashboard = element('div', undefined, 'feature-workspace');
  dashboard.dataset.surface = surface;
  const hero = element('header', undefined, 'workspace-hero');
  hero.id = 'workspace-overview';
  const heading = element('h1', 'ChangeLens');
  const logo = element('img', undefined, 'workspace-logo');
  logo.src = './changelens-logo.png';
  logo.alt = '';
  logo.width = 56;
  logo.height = 55;
  heading.prepend(logo);
  hero.append(heading);
  const project = main.querySelector('#project');
  if (project) { project.classList.add('workspace-context'); hero.append(project); }

  let workHome;
  function openConnection(action,feature) {
    const back=diagramView?.connectionReturn(feature);
    diagramView?.leave();
    workHome?.openConnection(action,back);
  }
  const connectionStatus=invoke ? mountConnectionStatus(hero,invoke,openConnection) : null;
  if (connectionStatus) invoke=connectionStatus.invoke;

  const navigator = element('nav', undefined, 'workspace-nav');
  navigator.setAttribute('aria-label', 'ChangeLens categories');
  const navGrid = element('div', undefined, 'workspace-flow');
  const sharedGrid = element('div', undefined, 'workspace-shared');
  navigator.append(element('h2', 'Change workflow'), navGrid, element('h3', 'Shared tools'), sharedGrid);

  const directory = element('section', undefined, 'workspace-directory');
  directory.id = 'feature-directory';
  const directoryTitle = element('h2', 'Find a feature');
  const searchLabel = element('label', 'Search ChangeLens', 'workspace-sr-only');
  const search = element('input');
  search.type = 'search';
  search.id = 'workspace-feature-search';
  search.placeholder = 'Search features, actions or settings';
  searchLabel.htmlFor = search.id;
  const searchModes = element('div', undefined, 'workspace-search-mode');
  const includeDetails = element('input');
  includeDetails.type = 'checkbox';
  includeDetails.checked = true;
  const includeDetailsLabel = element('label');
  includeDetailsLabel.append(includeDetails, document.createTextNode('Include actions and settings'));
  searchModes.append(includeDetailsLabel);
  const status = element('p', undefined, 'workspace-directory-status');
  status.setAttribute('role', 'status');
  const clearFilters = action('Clear search and filters', () => {
    search.value = '';
    locationFilter.value = '';
    render();
    search.focus();
  }, 'workspace-secondary');
  clearFilters.hidden = true;
  const entries = element('div', undefined, 'workspace-feature-grid');
  entries.id = 'workspace-feature-results';
  search.setAttribute('aria-controls', entries.id);
  const browseAll = action(`Browse all ${featureCount}`, () => {
    search.value = '';
    locationFilter.value = '';
    selectedCategory = null;
    render();
    search.focus({ preventScroll: true });
  }, 'workspace-secondary');
  const directoryHeading = element('div', undefined, 'workspace-directory-heading');
  directoryHeading.append(directoryTitle, browseAll);
  const searchFilters = element('div', undefined, 'workspace-filters');
  const filterLabel = element('label', 'Location');
  const locationFilter = element('select');
  for (const [value, label] of [['', 'Both locations'], ['project', 'Project page'], ['issue', 'Issue panel']]) {
    locationFilter.add(new Option(label, value));
  }
  filterLabel.append(locationFilter);
  const compactLabel = element('label');
  const compact = element('input');
  compact.type = 'checkbox';
  compactLabel.append(compact, document.createTextNode(' Compact rows'));
  searchFilters.append(filterLabel, compactLabel);
  const shortcuts = element('div', undefined, 'workspace-shortcuts');
  const featuredViews = element('div', undefined, 'workspace-shortcut-group workspace-role-views');
  const roles = [
    ['Reporter', 'Jira Change Reporting'],
    ['Owner', 'Owner Acknowledgement'],
    ['Reviewer', 'Release Readiness Dashboard'],
    ['Project admin', 'Guided Release Readiness Setup']
  ];
  featuredViews.setAttribute('aria-label', 'Role shortcuts');
  for (const [label, name] of roles) {
    featuredViews.append(action(label, () => openFeature(featureCatalog.get(name), null, true), 'workspace-secondary'));
  }
  const searchHeader = element('div', undefined, 'workspace-search-header');
  const options = element('details', undefined, 'workspace-view-options');
  options.append(element('summary', 'View options'), searchModes, searchFilters, featuredViews, shortcuts);
  const searchFrame = element('div', undefined, 'workspace-search-frame');
  const shortcut = element('span', undefined, 'workspace-keycaps');
  shortcut.setAttribute('aria-hidden', 'true');
  const apple = /Mac|iPhone|iPad/.test(window.navigator?.platform ?? '');
  shortcut.append(element('kbd', apple ? '⌘' : 'Ctrl'), element('kbd', 'K'));
  search.setAttribute('aria-keyshortcuts', 'Control+K Meta+K');
  searchFrame.append(search, shortcut);
  searchHeader.append(directoryHeading, searchLabel, searchFrame);
  const resultHeading = element('div', undefined, 'workspace-results-heading');
  const resultTitle = element('h3');
  resultHeading.append(resultTitle, status, clearFilters);
  directory.append(searchHeader, options, resultHeading, entries);
  let syncCrm;
  const crm = invoke && openIssue ? mountCrm({ document, invoke, surface, openIssue, onEnabled: enabled => syncCrm?.(enabled),
    openProject: surface === 'issue' ? otherSurface : null }) : null;
  const crmShortcut = crm ? action('CRM', () => crm.open(), 'workspace-secondary workspace-crm-shortcut') : null;
  if (crmShortcut) directoryHeading.append(crmShortcut);
  if (crm) navigator.append(action('Optional CRM', () => diagramView.openByName('Optional CRM'), 'workspace-secondary'));

  const localNavigation = element('div', undefined, 'workspace-context-switch');
  const otherName = surface === 'project' ? 'Issue panel' : 'Project page';
  const helper = element('p', surface === 'project'
    ? 'Issue features live in the ChangeLens panel on a Jira issue.'
    : 'Project settings and reports live in the ChangeLens project tab.');
  const switchPage = action(surface === 'project' ? 'Choose a Jira issue' : 'Open ChangeLens project tab', async event => {
    const target = event.currentTarget;
    target.disabled = true;
    try {
      if (surface === 'project' && diagramView?.active()) diagramView.leave();
      await otherSurface(selectedFeature?.name);
    }
    catch { helper.textContent = `Could not open the ${otherName.toLowerCase()}. Open it from Jira navigation.`; }
    finally { target.disabled = false; }
  }, 'workspace-secondary');
  localNavigation.append(helper, switchPage);
  directory.append(localNavigation);
  const breadcrumbs = element('p', undefined, 'workspace-breadcrumbs');
  breadcrumbs.setAttribute('aria-live', 'polite');
  const preview = element('section', undefined, 'workspace-preview');
  preview.setAttribute('aria-label', 'Selected feature');
  const layout = element('div', undefined, 'workspace-layout');
  layout.append(directory, preview);
  dashboard.append(hero, navigator, breadcrumbs, layout);
  if (surface === 'project' && featureStatus['sample-workspace'] !== 'internal') {
    const example = element('details');
    example.append(element('summary', 'Sample workspace'));
    mountDemoSample(document, example);
    hero.append(example);
  }
  if (crm) dashboard.append(crm.panel);
  const walkthrough = element('details', undefined, 'workspace-all-tools');
  walkthrough.append(element('summary', 'Review a change'),
    element('p', 'Use a Jira issue to collect and review evidence for a change.'));
  const steps = element('ol');
  for (const [name, instruction] of [
    ['Jira Change Reporting', 'Create a Jira issue for the change and set its owner and due date.'],
    ['Team-Reported Test Evidence', 'Run a test in your test environment and record the actual result on the Jira issue.'],
    ['Consumer Readiness', 'Identify affected consumers and record the evidence you have for them.'],
    ['Release Readiness Dashboard', 'Review the target, checklist and dependencies. Ask a configured approver to review the same snapshot.']
  ]) {
    const step = element('li');
    step.append(action(name, () => openFeature(featureCatalog.get(name), null, true), 'workspace-secondary'), element('p', instruction));
    steps.append(step);
  }
  walkthrough.append(steps);
  dashboard.append(walkthrough);
  preview.hidden = true;
  const media = window.matchMedia('(max-width: 620px)');

  const cards = new Map(Object.values(panelGroups[surface]).flat().map(id => [id, main.querySelector('#' + id)]));
  const originalPositions = new Map();
  const tools = element('details', undefined, 'workspace-all-tools');
  tools.append(element('summary', 'Tools on this screen'));
  const categoryButtons = new Map();
  let selectedCategory = surface === 'project' ? 'intake' : 'evidence';
  let selectedFeature = null;
  let selectedDetail = null;
  let diagramView;
  let previousFeature = null;
  let activeCard = null;
  let preferenceKey = null;
  let preferences = { pinned: [], recent: [], compact: false };
  const issueContext = surface === 'issue' && getContext ? getContext().catch(() => null) : Promise.resolve(null);
  function issueViewKey(context, issueKey) {
    return context?.cloudId && context?.accountId && issueKey
      ? `changelens-ui:issue-view:${context.cloudId}:${context.accountId}:${issueKey}` : null;
  }
  function mountIssueSwitch() {
    const field = element('label', 'Switch Jira issue');
    const input = element('input');
    input.placeholder = 'Issue key';
    input.maxLength = 66;
    field.append(input);
    const result = element('p');
    result.setAttribute('role', 'status');
    const button = action('Open issue', async () => {
      const issueKey = input.value.trim().toUpperCase();
      if (!/^[A-Z][A-Z0-9_]{0,49}-[1-9]\d{0,14}$/.test(issueKey)) {
        result.textContent = 'Enter a valid Jira issue key.';
        return;
      }
      result.textContent = 'Checking Jira access…';
      button.disabled = true;
      try {
        const value = await invoke('lookupReportedIssue', { issueKey });
        if (value.status !== 'found') throw new Error('Issue unavailable');
        const key = issueViewKey(await issueContext, value.issue.key);
        if (key && selectedFeature?.issue) {
          try { localStorage.setItem(key, JSON.stringify({ name: selectedFeature.name, at: Date.now() })); }
          catch { /* Jira can still open when browser storage is disabled. */ }
        }
        await openIssue(value.issue.key);
        result.textContent = 'Open ChangeLens on the destination issue to continue.';
      } catch { result.textContent = 'Could not open this issue. Check that it is visible in this project.'; }
      finally { button.disabled = false; }
    }, 'workspace-secondary');
    localNavigation.append(field, button, result);
  }


  for (const categoryId of [...workflowParts, ...sharedParts]) {
    const category = categories.find(item => item.id === categoryId);
    const group = element('section', undefined, 'workspace-group');
    group.dataset.category = category.id;
    group.id = `category-${category.id}`;
    const heading = element('h2', category.title);
    const groupHeading = element('div', undefined, 'workspace-group-heading');
    groupHeading.append(heading);
    const grid = element('div', undefined, 'workspace-panel-grid');
    const panels = panelGroups[surface][category.id].map(id => cards.get(id)).filter(Boolean);
    const navButton = action('', () => {
      selectedCategory = category.id;
      search.value = '';
      locationFilter.value = '';
      selectFeature(null, null, false);
      render();
      if (window.matchMedia('(max-width: 620px)').matches) status.scrollIntoView({ block: 'nearest' });
    }, 'workspace-category-link');
    navButton.dataset.category = category.id;
    navButton.setAttribute('aria-controls', directory.id);
    const count = element('span', `${category.features.length} features`, 'workspace-count');
    const marker = element('span', undefined, 'workspace-part-marker');
    marker.setAttribute('aria-hidden', 'true');
    navButton.append(marker, element('strong', category.short), count);
    categoryButtons.set(category.id, navButton);
    (workflowParts.includes(category.id) ? navGrid : sharedGrid).append(navButton);
    group.append(groupHeading, grid);
    for (const card of panels) {
      card.classList.add('workspace-panel');
      const placeholder = element('span');
      placeholder.hidden = true;
      grid.append(placeholder, card);
      originalPositions.set(card, placeholder);
    }
    if (panels.length) tools.append(group);
  }
  const overview = invoke && openIssue ? makeWorkspaceOverview({ surface, invoke, openIssue, openSource, getContext,
    openFeature: name => openFeature(featureCatalog.get(name), null, true) }) : null;
  if (overview) dashboard.append(overview);
  dashboard.append(tools);
  if (surface === 'issue' && invoke && openIssue) mountIssueSwitch();

  function savePreferences() {
    if (!preferenceKey) return;
    try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch { /* Storage may be disabled. */ }
  }

  function updateCategoryState() {
    const related = new Set(relatedFeatures(selectedFeature?.name).map(({ title }) => featureCatalog.get(title).category.id));
    for (const [id, button] of categoryButtons) {
      button.setAttribute('aria-pressed', String(id === selectedCategory));
      button.classList.toggle('workspace-related-part', id !== selectedCategory && related.has(id));
      const count = button.querySelector('.workspace-count');
      count.textContent = `${featureCatalogCount(id)} features${id !== selectedCategory && related.has(id) ? ' · Related' : ''}`;
    }
  }

  function featureCatalogCount(id) {
    return categories.find(category => category.id === id).features.length;
  }

  function selectFeature(feature, detail, focus = true) {
    if (activeCard) originalPositions.get(activeCard)?.after(activeCard);
    activeCard = null;
    if (selectedFeature && feature && selectedFeature !== feature) previousFeature = selectedFeature;
    selectedFeature = feature;
    selectedDetail = detail ?? null;
    preview.replaceChildren();
    preview.hidden = !feature;
    breadcrumbs.textContent = feature ? `ChangeLens / ${feature.category.title} / ${feature.name}` : '';
    if (!feature) return;
    preview.dataset.category = feature.category.id;
    const heading = element('h2', feature.name);
    const currentSurface = detail?.surface ?? (feature[surface] ? surface : surface === 'project' ? 'issue' : 'project');
    const location = currentSurface === 'project' ? 'Project page' : 'Issue panel';
    preview.append(heading, element('p', detail ? `${detail.name} · ${location}` : location, 'workspace-preview-location'));
    if (getShareLink) {
      const result = element('p');
      result.setAttribute('role', 'status');
      const share = action(surface === 'project' ? 'Copy feature link' : 'Copy Jira issue link', async () => {
        try {
          const url = await getShareLink(feature.name);
          if (!url) throw new Error('No share URL');
          try {
            await window.navigator.clipboard.writeText(String(url));
            result.textContent = 'Link copied.';
          } catch {
            const display = element('input');
            display.value = String(url);
            display.readOnly = true;
            display.setAttribute('aria-label', 'Link to copy');
            result.replaceChildren(display);
            display.select();
          }
        } catch { result.textContent = 'Could not create a share link.'; }
      }, 'workspace-secondary');
      preview.append(share, result);
    }
    preferences.recent = [feature.name, ...preferences.recent.filter(name => name !== feature.name)].slice(0, 5);
    savePreferences();
    const panelId = detail ? (detail.surface === surface ? detail.panel : null) : feature[surface];
    const panel = panelId ? cards.get(panelId) : null;
    if (panel) {
      activeCard = panel;
    } else {
      preview.append(element('p', `Open the ${location.toLowerCase()} to use this feature.`),
        action(currentSurface === 'issue' ? 'Choose a Jira issue' : 'Open ChangeLens project tab', () => switchPage.click(), 'workspace-secondary'));
      helper.textContent = `${feature.name} is in the ${location.toLowerCase()}.`;
    }
    const connections = relatedFeatures(feature.name);
    if (connections.length) {
      const relatedList = element('section', undefined, 'workspace-related-list');
      relatedList.append(element('h3', 'Connected features'));
      const more = element('details');
      more.append(element('summary', `${connections.length - 2} more connections`));
      for (const [position, { title, reason }] of connections.entries()) {
        const target = featureCatalog.get(title);
        const link = action('', () => openFeature(target, null, true), 'workspace-related-link');
        link.dataset.category = target.category.id;
        link.append(element('strong', title), element('span', reason));
        (position < 2 ? relatedList : more).append(link);
      }
      if (connections.length > 2) relatedList.append(more);
      preview.append(relatedList);
    }
    if (previousFeature && previousFeature !== feature) {
      const previous = previousFeature;
      preview.append(action(`Back to ${previous.name}`, () => openFeature(previous, null, true), 'workspace-secondary'));
    }
    if (panel) preview.append(panel);
    if (focus) jump(detail && panel ? panel : preview, detail?.name);
  }

  function openFeature(feature, detail, resetSearch = false) {
    if (!feature) return;
    if (resetSearch) { search.value = ''; locationFilter.value = ''; }
    if (!search.value.trim() && (selectedCategory || resetSearch)) selectedCategory = feature.category.id;
    selectFeature(feature, detail, false);
    render();
    diagramView?.sync(feature.name);
    jump(detail && activeCard ? activeCard : preview, detail?.name);
  }

  function renderShortcuts() {
    shortcuts.replaceChildren();
    for (const [label, names] of [['Pinned', preferences.pinned], ['Recent', preferences.recent]]) {
      if (!names.length) continue;
      const group = element('div', undefined, 'workspace-shortcut-group');
      group.append(element('strong', label));
      for (const name of names) {
        group.append(action(name, () => openFeature(featureCatalog.get(name)), 'workspace-secondary'));
      }
      shortcuts.append(group);
    }
  }

  function resultRow(feature, detail) {
    const row = element('div', undefined, 'workspace-result-row');
    const loc = detail ? [detail.surface] : ['project', 'issue'].filter(key => feature[key]);
    const location = loc.map(key => key === 'project' ? 'Project page' : 'Issue panel').join(' · ');
    const link = action('', () => openFeature(feature, detail), 'workspace-feature-link');
    link.dataset.category = feature.category.id;
    link.setAttribute('aria-pressed', String(selectedFeature?.name === feature.name && (detail ? selectedDetail?.name === detail.name && selectedDetail?.surface === detail.surface : !selectedDetail)));
    if (!detail) link.dataset.feature = feature.name;
    const label = detail?.name || feature.name;
    const resultLabel = element('span');
    const words = searchWords(search.value);
    for (const segment of label.split(/([a-z0-9]+)/gi)) {
      const term = words.find(value => segment.toLowerCase().startsWith(value));
      if (term) resultLabel.append(element('mark', segment.slice(0,term.length)), document.createTextNode(segment.slice(term.length)));
      else if (segment) resultLabel.append(document.createTextNode(segment));
    }
    const status = !detail && featuredStatus(feature.name);
    if (status) resultLabel.append(element('small', featureStatusLabels[status], 'cl-feature-status ' + status));
    link.append(resultLabel, element('span', location, 'workspace-location'));
    row.append(link);
    if (!detail) {
      const pinned = preferences.pinned.includes(feature.name);
      const pin = action(pinned ? 'Pinned' : 'Pin', () => {
        preferences.pinned = pinned ? preferences.pinned.filter(name => name !== feature.name) : [...preferences.pinned, feature.name];
        savePreferences();
        render();
        [...entries.querySelectorAll('.workspace-pin')].find(button => button.dataset.feature === feature.name)?.focus();
      }, 'workspace-pin');
      pin.dataset.feature = feature.name;
      pin.setAttribute('aria-label', `${pinned ? 'Unpin' : 'Pin'} ${feature.name}`);
      pin.setAttribute('aria-pressed', String(pinned));
      row.append(pin);
    }
    return row;
  }

  function render() {
    const query = searchWords(search.value).length > 0;
    const results = filterCatalog(search.value, { includeDetails: includeDetails.checked });
    const selected = query || !selectedCategory ? results : results.filter(category => category.id === selectedCategory);
    const matches = selected.map(category => ({
      ...category,
      features: category.features.map(feature => ({
        ...feature,
        matchedDetails: feature.matchedDetails?.filter(detail => !locationFilter.value || detail.surface === locationFilter.value)
      })).filter(feature => {
        if (!locationFilter.value) return true;
        const nameVisible = !query || feature.nameMatches;
        return (nameVisible && feature[locationFilter.value]) || feature.matchedDetails?.length;
      })
    })).filter(category => category.features.length);
    updateCategoryState();
    renderShortcuts();
    dashboard.classList.toggle('workspace-compact', preferences.compact);
    const matchedFeatures = matches.flatMap(category => category.features);
    const featureMatches = matchedFeatures.filter(feature => feature.nameMatches).length;
    const detailMatches = matchedFeatures.reduce((sum, feature) => sum + (feature.matchedDetails?.length ?? 0), 0);
    clearFilters.hidden = !search.value && !locationFilter.value;
    if (!query) {
      status.textContent = `${matchedFeatures.length} ${matchedFeatures.length === 1 ? 'feature' : 'features'}`;
    } else {
      status.textContent = `${featureMatches} feature ${featureMatches === 1 ? 'match' : 'matches'}` +
        (includeDetails.checked ? ` · ${detailMatches} action or setting ${detailMatches === 1 ? 'match' : 'matches'}` : '');
    }
    resultTitle.textContent = query ? 'Search results'
      : selectedCategory ? categories.find(category => category.id === selectedCategory).title : 'All features';
    layout.append(preview);
    entries.replaceChildren();
    for (const category of matches) {
      const tile = element('section', undefined, 'workspace-feature-list');
      tile.dataset.category = category.id;
      if (query || !selectedCategory) tile.append(element('h3', category.title));
      const list = element('ul');
      for (const feature of category.features) {
        const group = element('li', undefined, 'workspace-feature-entry');
        const parent = featureCatalog.get(feature.name);
        group.append(resultRow(parent));
        if (feature.matchedDetails?.length) {
          const details = element('ul', undefined, 'workspace-detail-results');
          details.setAttribute('aria-label', `Inside ${feature.name}`);
          for (const detail of feature.matchedDetails) {
            const item = element('li');
            item.append(resultRow(parent, detail));
            details.append(item);
          }
          group.append(details);
        }
        list.append(group);
      }
      tile.append(list);
      entries.append(tile);
    }
    const crmResult = crm && query && /^(?:(?:crm|customer)\s+)?(?:crm|customers?|accounts?|contacts?|notes?|impact|follow[- ]ups?)$/i.test(search.value.trim());
    if (crmResult) {
      const result = action('CRM · Customer accounts and impact', () => crm.open(), 'workspace-secondary workspace-crm-result');
      entries.append(result);
      status.textContent += ' · Optional CRM available in this directory';
    }
    let roadmapMatches = 0;
    if (query && !locationFilter.value) for (const [name, feature] of mapFeatures) {
      if (feature.status === 'internal' || featureCatalog.has(name) || name === 'Optional CRM' || !searchWords(search.value).every(word => name.toLowerCase().includes(word))) continue;
      entries.append(action(name + ' · ' + feature.status, () => diagramView.openByName(name), 'workspace-secondary workspace-crm-result'));
      roadmapMatches++;
    }
    if (!matchedFeatures.length && !crmResult && !roadmapMatches) {
      entries.append(element('p', 'No matches. Try another search or clear the filters.', 'workspace-empty'));
      const correction = query ? suggestCatalogQuery(search.value, { includeDetails: includeDetails.checked }) : null;
      if (correction && !locationFilter.value) entries.append(action('Search for ' + correction, () => {
        search.value = correction;
        render();
        search.focus();
      }, 'workspace-secondary'));
    }
    placePreview();
  }

  function placePreview() {
    if (diagramView?.dock()) return;
    const buttons = [...entries.querySelectorAll('.workspace-feature-link')];
    const selected = buttons.find(button => button.dataset.feature === selectedFeature?.name);
    if (media.matches && selected) selected.parentElement.after(preview);
    else layout.append(preview);
  }

  media.addEventListener('change', placePreview);
  function updateResults() {
    render();
  }

  search.addEventListener('input', updateResults);
  includeDetails.addEventListener('change', updateResults);
  locationFilter.addEventListener('change', updateResults);
  compact.addEventListener('change', () => {
    preferences.compact = compact.checked;
    savePreferences();
    render();
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (diagramView?.active()) diagramView.search();
      else search.focus();
    }
  });
  const searchResults = () => [...entries.querySelectorAll('.workspace-feature-link, .workspace-crm-result')];
  search.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    const results = searchResults();
    if (!results.length) return;
    event.preventDefault();
    if (event.key === 'Enter') results[0].click();
    else results.at(event.key === 'ArrowUp' ? -1 : 0)?.focus();
  });
  entries.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp', 'Escape'].includes(event.key)) return;
    const results = searchResults();
    const index = results.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    if (event.key === 'Escape' || (index === 0 && event.key === 'ArrowUp')) search.focus();
    else results[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
  });
  for (const divider of [...main.children].filter(node => node.tagName === 'HR')) divider.remove();
  const leftovers = [...main.children].filter(node => !node.matches('.notice, header'));
  if (leftovers.length) {
    const additional = element('section', undefined, 'workspace-group');
    additional.append(element('h2', 'Additional tools'), ...leftovers);
    dashboard.append(additional);
  }
  main.replaceChildren(dashboard);
  diagramView = mountDiagram({dashboard, hero, preview, crm, surface, invoke, getContext, otherSurface, connectionStatus, openConnection,
    activate: (name, detail) => openFeature(featureCatalog.get(name), detail, true),
    current: () => selectedFeature?.name,
    reset: () => { selectFeature(null, null, false); render(); },
    restore: placePreview});
  const openHomeFeature = name => {
    if (name === 'Optional CRM' && crm) return void crm.open();
    if (featureCatalog.has(name)) return openFeature(featureCatalog.get(name), null, true);
    if (mapFeatures.has(name)) diagramView.openByName(name);
  };
  if (invoke && surface === 'issue') {
    main.addEventListener('changelens:open-checklist', () => openHomeFeature('Saved Review Checklists'));
    const proofBadge = action(incidentProofLabel(undefined, undefined, checkTitle),
      () => openHomeFeature('Replay a resolved incident'), 'workspace-secondary cl-proof-badge');
    proofBadge.setAttribute('aria-live', 'polite');
    hero.append(proofBadge);
    void invoke('getChangeSummaryCriteria').then(data => {
      proofBadge.textContent = incidentProofLabel(data?.criteria, data?.maxAgeHours, checkTitle);
    }).catch(() => {});
  }
  if (invoke) workHome = mountWorkHome({
    hero, surface, invoke,
    openFeature: openHomeFeature,
    onArea: area => { dashboard.dataset.homeArea = area; },
    mountReports: anchor => {
      const activity = mountDailyChanges(anchor, invoke, getContext);
      const openReports = () => surface === 'issue'
        ? otherSurface('Project Reports and Saved Baselines')
        : openHomeFeature('Project Reports and Saved Baselines');
      if (surface === 'issue' && otherSurface) {
        mountChangeStatusSummary(activity, invoke, openReports, openHomeFeature);
      } else {
        activity.after(action('Open project report', openReports, 'workspace-secondary'));
        mountProjectStatusSummary(activity,invoke);
      }
    },
    openIssue:async (issueKey, feature) => {
    const context = await getContext?.().catch(() => null);
    const key = issueViewKey(context,issueKey);
    if (key && feature) {
      try { localStorage.setItem(key, JSON.stringify({name:feature, at:Date.now()})); } catch {}
    }
    await openIssue(issueKey);
  }});
  if (workHome) syncCrm=workHome.syncCrm;
  if (overview && surface === 'project') {
    const changes = overview.querySelector('details');
    if (changes) {
      changes.classList.add('cld-project-changes');

    }
  }
  render();
  if (getInitialFeature) {
    getInitialFeature().then(name => {
      if (name === 'CRM' && crm) void crm.open();
      else if (mapFeatures.has(name) && !featureCatalog.has(name)) diagramView.openByName(name);
      else if (!selectedFeature && featureCatalog.has(name)) openFeature(featureCatalog.get(name), null, true);
    }).catch(() => {});
  }
  if (getContext) {
    getContext().then(context => {
      if (!context.accountId || !context.cloudId) return;
      preferenceKey = `changelens-ui:${context.cloudId}:${context.accountId}:${surface}`;
      const saved = readPreferences(preferenceKey);
      preferences = {
        pinned: [...new Set([...preferences.pinned, ...saved.pinned])],
        recent: [...new Set([...preferences.recent, ...saved.recent])].slice(0, 5),
        compact: preferences.compact || saved.compact
      };
      compact.checked = preferences.compact;
      const handoff = issueViewKey(context, context.extension?.issue?.key);
      if (surface === 'issue' && handoff && !selectedFeature) {
        try {
          const savedView = JSON.parse(localStorage.getItem(handoff) || 'null');
          localStorage.removeItem(handoff);
          if (savedView && Date.now() - savedView.at < 15 * 60 * 1000 && mapFeatures.has(savedView.name)) {
            if (featureCatalog.get(savedView.name)?.issue) openFeature(featureCatalog.get(savedView.name), null, true);
            else if (!featureCatalog.has(savedView.name)) diagramView.openByName(savedView.name);
          }
        } catch { /* Invalid or inaccessible storage should not disrupt the workspace. */ }
      }
      render();
    }).catch(() => {});
  }
}
