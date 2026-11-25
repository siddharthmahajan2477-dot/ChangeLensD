import api, { route } from '@forge/api';
import { readPage } from './page.js';
import { appendPageUpdate } from './append.js';

// Invoke from a user-initiated UI resolver; never supply an account ID from UI.
export async function getConfluencePage({ payload }) {
  return readPage(payload, {
    requestPage: (pageId) => api.asUser().requestConfluence(
      route`/wiki/api/v2/pages/${pageId}?body-format=storage`,
      { headers: { Accept: 'application/json' } }
    ),
  });
}

export async function appendConfluenceUpdate({ payload }) {
  return appendPageUpdate(payload, {
    read: (input) => getConfluencePage({ payload: input }),
    update: (id, body) => api.asUser().requestConfluence(route`/wiki/api/v2/pages/${id}`, {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
  });
}
