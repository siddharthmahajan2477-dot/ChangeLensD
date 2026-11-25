/**
 * Explore visible Jira work-item links. This is a candidate graph, not a
 * complete runtime/service or package dependency map.
 *
 * `fetchIssue` is supplied by the Forge resolver and MUST use the current
 * user's Jira permissions. Exceptions from the root are propagated; errors
 * on other nodes are explicitly marked as unavailable. No app-as-user
 * impersonation or asApp access is performed here.
 */
export async function discoverLinkedCandidates({ rootKey, fetchIssue, maxDepth = 2, maxNodes = 20, clock = () => new Date() } = {}) {
  const isKey = (value) => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,99}-[1-9][0-9]{0,14}$/.test(value);
  if (!isKey(rootKey) || typeof fetchIssue !== 'function') throw new TypeError('A valid Jira issue key and authorized fetchIssue are required.');
  if (!Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 2 || !Number.isInteger(maxNodes) || maxNodes < 1 || maxNodes > 50) throw new RangeError('Invalid discovery limits.');
  const startedAt = clock();
  if (!(startedAt instanceof Date) || Number.isNaN(startedAt.valueOf())) throw new TypeError('clock must return a valid date');
  const queue = [{ key: rootKey, depth: 0 }];
  const visited = new Set(); const queued = new Set([rootKey]);
  const nodes = []; const edges = []; const maxEdges = 200; const reasons = new Set(['depth-limited', 'jira-links-only', 'permission-filtered']);
  let incomplete = false;
  while (queue.length) {
    const {key, depth} = queue.shift();
    if (visited.has(key)) continue;
    visited.add(key);
    let issue;
    try { issue = await fetchIssue(key); }
    catch (error) {
      if (depth === 0) throw error;
      nodes.push({ key, depth, status: 'unavailable' });
      reasons.add('issue-unavailable'); incomplete = true;
      continue;
    }
    if (!issue || !issue.fields || typeof issue.fields !== 'object' || typeof issue.key !== 'string') {
      if (depth === 0) throw new Error('Jira returned an invalid root issue.');
      nodes.push({ key, depth, status: 'unavailable' }); reasons.add('invalid-issue'); incomplete = true;
      continue;
    }
    const f = issue.fields;
    nodes.push({ key: issue.key, depth, status: 'available', summary: typeof f.summary === 'string' ? f.summary : null,
      workStatus: typeof f.status?.name === 'string' ? f.status.name : null,
      owner: typeof f.assignee?.displayName === 'string' ? f.assignee.displayName : null });
    if (depth >= maxDepth) continue;
    if (!Array.isArray(f.issuelinks)) { reasons.add('links-unavailable'); incomplete = true; continue; }
    for (const link of f.issuelinks) {
      if (edges.length >= maxEdges) { reasons.add('edge-limit'); incomplete = true; break; }
      const target = link?.outwardIssue ?? link?.inwardIssue;
      if (!isKey(target?.key)) { reasons.add('link-target-unavailable'); incomplete = true; continue; }
      const outward = Boolean(link.outwardIssue);
      edges.push({ from: issue.key, to: target.key,
        relationship: (outward ? link.type?.outward : link.type?.inward) ?? null,
        relationshipType: link.type?.name ?? null,
        direction: outward ? 'outward' : 'inward', source: 'jira-issue-link', depth: depth + 1 });
      if (!queued.has(target.key)) {
        if (queued.size >= maxNodes) { reasons.add('node-limit'); incomplete = true; continue; }
        queued.add(target.key); queue.push({ key: target.key, depth: depth + 1 });
      }
    }
  }
  return { rootKey, checkedAt: startedAt.toISOString(), source: 'Jira issue links visible to the current user',
    scope: { maxDepth, maxNodes, maxEdges, coverage: 'partial', incomplete, reasons: [...reasons] }, nodes, edges };
}
