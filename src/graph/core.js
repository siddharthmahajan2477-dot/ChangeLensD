export const LINKED_PR_QUERY = `query ChangeLens_LinkedPullRequests($id: ID!) {
  jiraWorkItemLinkedExternalPullRequests(id: $id, first: 25) {
    edges { node { __typename ... on ExternalPullRequest { id displayName status url lastUpdatedAt } } }
    pageInfo { hasNextPage endCursor }
  }
}`;

export function issueAri(cloudId, issueId) {
  if (typeof cloudId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(cloudId)) throw new Error('Invalid Jira site context.');
  const id = String(issueId ?? '');
  if (!/^\d{1,20}$/.test(id)) throw new Error('Invalid Jira issue ID.');
  return `ari:cloud:jira:${cloudId}:issue/${id}`;
}
function safeUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}
const safeText = (value, max = 500) => typeof value === 'string' && value.trim() ? value.slice(0, max) : null;
function graphErrorMessage(errors) {
  const codes = errors.map(error => String(error?.extensions?.code || '').toUpperCase());
  if (codes.some(code => ['UNAUTHENTICATED', 'UNAUTHORIZED', 'FORBIDDEN', 'ACCESS_DENIED'].includes(code))) return 'Teamwork Graph denied access. Check the current user’s access, app scopes and site configuration.';
  if (codes.some(code => ['GRAPHQL_VALIDATION_FAILED', 'BAD_USER_INPUT'].includes(code))) return 'Teamwork Graph could not validate the request. The Graph schema or issue context may have changed.';
  return 'Teamwork Graph returned an error or incomplete data. Check Graph access and site configuration.';
}
export function parseGraphResult(result) {
  if (!result || typeof result !== 'object') return { status: 'unavailable', message: 'Teamwork Graph returned an invalid response.' };
  if (Array.isArray(result.errors) && result.errors.length) return { status: 'unavailable', message: graphErrorMessage(result.errors) };
  const data = result.data?.jiraWorkItemLinkedExternalPullRequests;
  if (!Array.isArray(data?.edges) || typeof data?.pageInfo?.hasNextPage !== 'boolean') return { status: 'unavailable', message: 'Teamwork Graph did not return a complete connection.' };
  const requests = [];
  const seen = new Set();
  let omitted = Math.max(0, data.edges.length - 25);
  for (const edge of data.edges.slice(0, 25)) {
    const node = edge?.node;
    if (!node || node.__typename !== 'ExternalPullRequest' || typeof node.id !== 'string' || !node.id) { omitted++; continue; }
    if (seen.has(node.id)) { omitted++; continue; }
    seen.add(node.id);
    requests.push({ id: node.id, name: safeText(node.displayName), status: safeText(node.status), url: safeUrl(node.url), updatedAt: safeText(node.lastUpdatedAt) });
  }
  return { status: 'ok', requests, hasMore: data.pageInfo.hasNextPage, omitted, note: 'Only graph-indexed pull requests visible to the current user are shown. An empty or incomplete result does not prove no related pull requests exist.' };
}
/** The context issue, not a user-supplied graph ID, is authorized through Jira first. */
export async function readLinkedPullRequests(context, { readIssue, queryGraph }) {
  const issueKey = context?.extension?.issue?.key;
  if (typeof issueKey !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,49}-[1-9]\d{0,14}$/.test(issueKey)) return { status: 'unavailable', message: 'Open ChangeLens from a Jira issue.' };
  if (typeof readIssue !== 'function' || typeof queryGraph !== 'function') throw new TypeError('Adapters are required.');
  let response;
  try { response = await readIssue(issueKey); }
  catch { return { status: 'unavailable', message: 'Could not check Jira issue access.' }; }
  if (!response.ok) return { status: 'unavailable', message: 'Issue not found or not accessible to the current user.' };
  let ari;
  try {
    const issue = await response.json();
    const expectedId = context.extension.issue.id;
    if (expectedId != null && String(expectedId) !== String(issue.id)) throw new Error('Issue identity changed.');
    ari = issueAri(context.cloudId, issue.id);
  }
  catch { return { status: 'unavailable', message: 'Jira issue ID or site context is unavailable.' }; }
  try { return parseGraphResult(await queryGraph(LINKED_PR_QUERY, { id: ari })); }
  catch { return { status: 'unavailable', message: 'Teamwork Graph is unavailable to the current user or site.' }; }
}
