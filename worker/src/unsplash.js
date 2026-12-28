// Unsplash as a photo source. To use another one, write a module with the same
// fetchPhotos(env) that returns { id, color, src, author, source } objects.

const WIDTH = 2560;

function withParams(url, params) {
  const result = new URL(url);
  // Existing parameters stay: Unsplash requires `ixid` on every image URL.
  for (const [key, value] of Object.entries(params)) result.searchParams.set(key, value);
  return result.href;
}

export function toPhoto(photo, appName) {
  const credit = { utm_source: appName, utm_medium: 'referral' };
  return {
    id: photo.id,
    color: photo.color,
    src: withParams(photo.urls.raw, { w: WIDTH, fit: 'max', q: 80, auto: 'format' }),
    author: { name: photo.user.name, link: withParams(photo.user.links.html, credit) },
    source: { name: 'Unsplash', link: withParams('https://unsplash.com/', credit) },
  };
}

async function search(query, env) {
  const url = withParams('https://api.unsplash.com/photos/random', {
    query, count: 30, orientation: 'landscape', content_filter: 'high',
  });
  const response = await fetch(url, {
    headers: { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}`, 'Accept-Version': 'v1' },
  });
  if (!response.ok) throw new Error(`Unsplash answered ${response.status} for "${query}"`);
  return (await response.json()).map((photo) => toPhoto(photo, env.APP_NAME));
}

export async function fetchPhotos(env) {
  if (!env.UNSPLASH_ACCESS_KEY) throw new Error('UNSPLASH_ACCESS_KEY is not set');
  const queries = env.QUERIES.split(',').map((query) => query.trim()).filter(Boolean);
  const results = await Promise.allSettled(queries.map((query) => search(query, env)));
  const failed = results.filter((result) => result.status === 'rejected');
  for (const { reason } of failed) console.error(reason.message);
  if (failed.length === results.length) throw new Error('No Unsplash request succeeded');
  return results.flatMap((result) => result.value ?? []);
}
