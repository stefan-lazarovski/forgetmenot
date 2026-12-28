// Pure helpers for photos.js.

const DAY = 86_400_000;

const isHttps = (value) => typeof value === 'string' && value.startsWith('https://');

/** Whether an entry from the online list can be shown and credited. */
export const isPhoto = (photo) =>
  Boolean(photo?.id && photo.author?.name && photo.source?.name) &&
  [photo.src, photo.author.link, photo.source.link].every(isHttps);

export const needsRefresh = (stored, url, now) =>
  !stored?.photos?.length || stored.url !== url || now - stored.fetchedAt > DAY;

/** Random, avoiding recent photos (newest first in `recentIds`) for up to half the list. */
export function choosePhoto(photos, recentIds, random = Math.random) {
  const avoid = new Set(recentIds.slice(0, Math.max(1, Math.floor(photos.length / 2))));
  const fresh = photos.filter((photo) => !avoid.has(photo.id));
  const choices = fresh.length ? fresh : photos;
  return choices[Math.floor(random() * choices.length)];
}
