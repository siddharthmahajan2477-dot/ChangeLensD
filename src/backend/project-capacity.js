import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';

// Legacy note metadata identifies the Jira issue, but predates the project field.
// Count an inaccessible issue conservatively. Never query the encrypted secret.
async function legacyReservations(projectId, known) {
  const seen = new Set(known.map(entry => entry.code));
  const projects = new Map();
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith('cl-note:')).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    for (const {key, value} of page.results) {
      const match = /^cl-note:(\d+):([a-f0-9-]{36})$/.exec(key);
      if (!match || seen.has(match[2])) continue;
      // Metadata and audit reservations live for 35 days, beyond secret expiry.
      if (!value || typeof value.expires !== 'string') throw Error('Invalid note metadata.');
      const expires = Date.now() + 35 * 86400000;
      const issueId = match[1];
      if (!projects.has(issueId)) {
        const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}?fields=project`);
        if (!response.ok && ![403,404].includes(response.status)) throw Error('Project unavailable.');
        projects.set(issueId, response.ok ? String((await response.json()).fields.project.id) : null);
      }
      const owner = projects.get(issueId);
      if (owner !== null && owner !== String(projectId)) continue;
      known.push({code:match[2], expires});
      seen.add(match[2]);
      if (known.length >= 500) throw Error('Project capacity reached.');
    }
    cursor = page.nextCursor;
  } while (cursor);
}

// A failed note creation keeps its reservation until the metadata would expire.
export async function reserveNote(projectId, code) {
  if (!/^\d{1,20}$/.test(projectId)) throw Error('Project unavailable.');
  const key = 'cl-project-note-cap:' + projectId;
  const lock = key + ':lease';
  await kvs.set(lock, true, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { unit: 'MINUTES', value: 10 } });
  try {
    const now = Date.now();
    const live = ((await kvs.get(key)) ?? []).filter(entry => entry.expires > now);
    const migrated = await kvs.get(key + ':indexed');
    if (!migrated) await legacyReservations(projectId, live);
    if (live.length >= 500) throw Error('Project capacity reached.');
    live.push({ code, expires: now + 35 * 86400000 });
    await kvs.transact().set(key, live).set(key + ':indexed', true).execute();
  } finally {
    await kvs.delete(lock);
  }
}

export async function updateExceptionSubscription(project, key, value) {
  if (!/^\d{1,20}$/.test(project)) throw Error('Project unavailable.');
  const base = 'cl-project-exception-cap:' + project;
  const lock = base + ':lease';
  await kvs.set(lock, true, {keyPolicy:'FAIL_IF_EXISTS', ttl:{unit:'MINUTES',value:10}});
  try {
    let count = await kvs.get(base);
    if (count == null) {
      count = 0;
      let cursor;
      do {
        let page = kvs.query().where('key', WhereConditions.beginsWith('cl-expiry-sub:')).limit(100);
        if (cursor) page = page.cursor(cursor);
        const result = await page.getMany();
        count += result.results.filter(item => String(item.value.project) === project).length;
        cursor = result.nextCursor;
      } while (cursor);
    }
    if (!Number.isSafeInteger(count) || count < 0) throw Error('Capacity unavailable.');
    const current = await kvs.get(key);
    if (current && String(current.project) !== project) throw Error('Project changed.');
    if (value && !current && count >= 100) throw Error('Project capacity reached.');
    const tx = kvs.transact();
    if (value) tx.set(key, value);
    else tx.delete(key);
    await tx.set(base, count + Number(Boolean(value)) - Number(Boolean(current))).execute();
  } finally {
    await kvs.delete(lock);
  }
}
