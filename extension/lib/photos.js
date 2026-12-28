// Photo source. The page uses only nextPhoto() and prepareNextPhoto().
//
// The photo's colour must be known before the first paint, but extension storage
// is asynchronous. So each tab chooses and preloads the photo for the next tab and
// leaves it in localStorage, which is synchronous. It also makes that tab open fast.
import { getPhotoList, setPhotoList } from './browser.js';
import { photos as bundled } from './photos.data.js';
import { choosePhoto, isPhoto, needsRefresh } from './photos.pick.js';
import { photosUrl } from './settings.js';

const NEXT = 'nextPhoto';
const RECENT = 'recentPhotos';

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function nextPhoto() {
  const prepared = read(NEXT, null);
  const recent = read(RECENT, []);
  const usable = prepared && (isPhoto(prepared) || bundled.some((photo) => photo.id === prepared.id));
  const photo = usable ? prepared : choosePhoto(bundled, recent);
  localStorage.setItem(RECENT, JSON.stringify([photo.id, ...recent.filter((id) => id !== photo.id)].slice(0, 50)));
  return photo;
}

async function onlinePhotos() {
  if (!photosUrl) return [];
  const stored = await getPhotoList();
  if (!needsRefresh(stored, photosUrl, Date.now())) return stored.photos;
  try {
    const response = await fetch(photosUrl, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`Photo list: HTTP ${response.status}`);
    const photos = (await response.json()).photos.filter(isPhoto);
    if (!photos.length) throw new Error('Photo list: no usable photos');
    await setPhotoList({ url: photosUrl, fetchedAt: Date.now(), photos });
    return photos;
  } catch (error) {
    console.warn(error);
    return stored?.url === photosUrl ? stored.photos : [];
  }
}

/** Choose and preload the next tab's photo. Falls back to a bundled one, such as when offline. */
export async function prepareNextPhoto({ offline = false } = {}) {
  const online = offline ? [] : await onlinePhotos();
  const photo = choosePhoto(online.length ? online : bundled, read(RECENT, []));
  localStorage.setItem(NEXT, JSON.stringify(photo));
  new Image().src = photo.src;
}
