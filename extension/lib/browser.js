// The only module that touches chrome.* APIs.
// Under `npm run dev` there is no extension, so an in-memory stand-in is used.
// The production build drops it.

let api = globalThis.chrome?.bookmarks ? globalThis.chrome : null;

async function chromeApi() {
  if (!api && import.meta.env.DEV) api = (await import('./browser.mock.js')).mock;
  return api;
}

export async function getBookmarkTree() {
  return (await chromeApi()).bookmarks.getTree();
}

/** Remove one bookmark. Resolves if it is already gone; rejects if it could not be removed. */
export async function removeBookmark(id) {
  const { bookmarks } = await chromeApi();
  try {
    await bookmarks.remove(id);
  } catch (error) {
    const stillThere = await bookmarks.get(id).then(() => true, () => false);
    if (stillThere) throw error;
  }
}

export async function getHistory() {
  const { history = {} } = await (await chromeApi()).storage.local.get('history');
  return history;
}

/** Apply `change` to the stored history. Locked so that two open tabs cannot overwrite each other. */
export async function updateHistory(change) {
  const { storage } = await chromeApi();
  return navigator.locks.request('history', async () => {
    const history = await getHistory();
    change(history);
    await storage.local.set({ history });
    return history;
  });
}

export async function getPhotoList() {
  return (await (await chromeApi()).storage.local.get('photoList')).photoList;
}

export async function setPhotoList(photoList) {
  await (await chromeApi()).storage.local.set({ photoList });
}

/** 'left' or 'right'. Synced between the user's devices. */
export async function getCorner() {
  const { corner } = await (await chromeApi()).storage.sync.get('corner');
  return corner === 'left' ? 'left' : 'right';
}

export async function setCorner(corner) {
  await (await chromeApi()).storage.sync.set({ corner });
}

/** See lib/folders.js. Not synced: a folder has a different ID on each device. */
export async function getFolderChoices() {
  const { folders = {} } = await (await chromeApi()).storage.local.get('folders');
  return folders;
}

/** Replace the stored choices with what `change` returns for them. Locked like the history. */
export async function updateFolderChoices(change) {
  const { storage } = await chromeApi();
  return navigator.locks.request('folders', async () => {
    const folders = change(await getFolderChoices());
    await storage.local.set({ folders });
    return folders;
  });
}
