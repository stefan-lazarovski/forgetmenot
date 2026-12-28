import { fetchPhotos } from './unsplash.js';

const LIST = 'photos';
const ATTEMPT = 'first-fill-attempted';
const MAX_PHOTOS = 400;

/** New photos first, without duplicates; the oldest drop off the end. */
export function merge(fresh, stored) {
  const byId = new Map();
  for (const photo of [...fresh, ...stored]) if (!byId.has(photo.id)) byId.set(photo.id, photo);
  return [...byId.values()].slice(0, MAX_PHOTOS);
}

async function refresh(env) {
  const [fresh, stored] = await Promise.all([fetchPhotos(env), env.PHOTOS.get(LIST, 'json')]);
  const photos = merge(fresh, stored ?? []);
  await env.PHOTOS.put(LIST, JSON.stringify(photos));
  return photos;
}

// Lets a new deployment work before its first scheduled run. At most one try
// every 10 minutes, so visitors cannot use up the hourly API allowance.
async function firstFill(env) {
  if (await env.PHOTOS.get(ATTEMPT)) return null;
  await env.PHOTOS.put(ATTEMPT, '1', { expirationTtl: 600 });
  return refresh(env).catch((error) => {
    console.error(error.message);
    return null;
  });
}

const json = (body, status, maxAge) =>
  Response.json(body, {
    status,
    headers: {
      'access-control-allow-origin': '*',
      'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    },
  });

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' || new URL(request.url).pathname !== '/photos.json') {
      return json({ error: 'Not found' }, 404);
    }
    const photos = (await env.PHOTOS.get(LIST, 'json')) ?? (await firstFill(env));
    return photos ? json({ photos }, 200, 3600) : json({ error: 'No photos yet' }, 503);
  },

  async scheduled(event, env) {
    await refresh(env);
  },
};
