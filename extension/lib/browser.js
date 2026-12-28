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
