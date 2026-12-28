import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { merge } from '../worker/src/index.js';
import { toPhoto } from '../worker/src/unsplash.js';

const raw = (id) => ({
  id, color: '#6E633A',
  urls: { raw: `https://images.unsplash.com/photo-${id}?ixid=abc` },
  user: { name: 'Ada', links: { html: 'https://unsplash.com/@ada' } },
});

function setup(t, answer) {
  const store = new Map();
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: new URL(url), options });
    return answer(calls.length);
  });
  t.mock.method(console, 'error', () => {});
  const env = {
    UNSPLASH_ACCESS_KEY: 'secret-key', APP_NAME: 'my_app', QUERIES: 'forest, coast',
    PHOTOS: {
      get: async (key, type) => (type === 'json' ? JSON.parse(store.get(key) ?? 'null') : store.get(key) ?? null),
      put: async (key, value) => void store.set(key, value),
    },
  };
  const get = (path = '/photos.json', init) => worker.fetch(new Request(`https://w.example${path}`, init), env);
  return { env, calls, store, get };
}

test('a photo keeps ixid and credits with UTM parameters', () => {
  const photo = toPhoto(raw('x'), 'my_app');
  const src = new URL(photo.src);
  assert.equal(src.searchParams.get('ixid'), 'abc');
  assert.equal(src.searchParams.get('w'), '2560');
  assert.equal(photo.author.link, 'https://unsplash.com/@ada?utm_source=my_app&utm_medium=referral');
});

test('merge puts new photos first, drops duplicates and caps the list', () => {
  const list = (from, to) => Array.from({ length: to - from }, (_, i) => ({ id: from + i }));
  assert.deepEqual(merge([{ id: 2 }, { id: 3 }], [{ id: 1 }, { id: 2 }]).map((p) => p.id), [2, 3, 1]);
  assert.equal(merge(list(0, 180), list(100, 500)).length, 400);
});

test('the scheduled run stores one batch per query', async (t) => {
  const { env, calls, get } = setup(t, (n) => Response.json([raw(`p${n}`), raw('same')]));
  await worker.scheduled({}, env);
  assert.deepEqual(calls.map((c) => c.url.searchParams.get('query')), ['forest', 'coast']);
  assert.equal(calls[0].options.headers.Authorization, 'Client-ID secret-key');
  const response = await get();
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  const text = await response.text();
  assert.deepEqual(JSON.parse(text).photos.map((p) => p.id), ['p1', 'same', 'p2']);
  assert.ok(!text.includes('secret-key'));
  assert.equal(calls.length, 2, 'serving the list must not call Unsplash');
});

test('one failed query does not lose the others', async (t) => {
  const { env, get } = setup(t, (n) => (n === 1 ? new Response('', { status: 403 }) : Response.json([raw('ok')])));
  await worker.scheduled({}, env);
  assert.equal((await (await get()).json()).photos.length, 1);
});

test('a failed run keeps the stored list', async (t) => {
  const { env, store, get } = setup(t, () => new Response('', { status: 500 }));
  store.set('photos', JSON.stringify([{ id: 'old' }]));
  await assert.rejects(worker.scheduled({}, env));
  assert.equal((await (await get()).json()).photos[0].id, 'old');
});

test('an empty store is filled on demand, but not again while failing', async (t) => {
  const { calls, get } = setup(t, () => new Response('', { status: 500 }));
  assert.equal((await get()).status, 503);
  assert.equal((await get()).status, 503);
  assert.equal(calls.length, 2);
});

test('other paths and methods are refused', async (t) => {
  const { calls, get } = setup(t, () => Response.json([]));
  assert.equal((await get('/')).status, 404);
  assert.equal((await get('/photos.json', { method: 'POST' })).status, 404);
  assert.equal(calls.length, 0);
});
