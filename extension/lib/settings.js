import { getCorner, getFolderChoices, setCorner } from './browser.js';

// The Worker's address, e.g. 'https://photos.example.com/photos.json'.
// Empty: only the bundled photos are used.
export const photosUrl = import.meta.env.VITE_PHOTOS_URL ?? 'https://bookmark-resurfacer.stefan-lazarovski.workers.dev/photos.json';

// A copy of the corner in localStorage, because the page needs it before the first
// paint and extension storage is too slow for that.
export const cornerForFirstPaint = () => (localStorage.getItem('corner') === 'left' ? 'left' : 'right');

export async function loadSettings() {
  const [corner, folders] = await Promise.all([getCorner(), getFolderChoices()]);
  localStorage.setItem('corner', corner);
  return { corner, folders };
}

export async function saveCorner(corner) {
  await setCorner(corner);
  localStorage.setItem('corner', corner);
}
