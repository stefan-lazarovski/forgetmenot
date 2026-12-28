// Fixed for now. The settings page (build step 3) will make these editable.
export const settings = {
  corner: 'right', // 'right' or 'left'
  includeBookmarksBar: false,
};

// The Worker's address, e.g. 'https://photos.example.com/photos.json'.
// Empty: only the bundled photos are used.
export const photosUrl = import.meta.env.VITE_PHOTOS_URL ?? 'https://bookmark-resurfacer.stefan-lazarovski.workers.dev/photos.json';
