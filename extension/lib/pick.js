// Bookmark selection. Pure functions: no browser calls, no clock, no hidden randomness.

const DAY = 86_400_000;
const YEAR = 365.25 * DAY;
const SKIP_FOR = 14 * DAY;
const MAX_RECENT = 100;

const isWebUrl = (url) => /^https?:\/\//i.test(url ?? '');

// `folderType` needs Chrome 134+. Before that the bar always has the ID "1".
const isBookmarksBar = (node) =>
  node.folderType ? node.folderType === 'bookmarks-bar' : node.id === '1' && node.parentId === '0';

/** Flatten a chrome.bookmarks tree into the bookmarks the card may show. */
export function flatten(tree, { includeBookmarksBar = false } = {}) {
  const found = [];
  const visit = (node, folder) => {
    if (node.unmodifiable) return;
    if (node.url !== undefined) {
      if (isWebUrl(node.url)) {
        const { id, url, dateAdded, dateLastUsed } = node;
        found.push({ id, url, title: node.title?.trim() || url, folder, dateAdded, dateLastUsed });
      }
      return;
    }
    if (!includeBookmarksBar && isBookmarksBar(node)) return;
    for (const child of node.children ?? []) visit(child, node.title ?? '');
  };
  for (const root of tree) visit(root, '');
  return found;
}

/** Higher for older bookmarks and for ones not opened, or not opened lately. */
export function weight(bookmark, record, now) {
  const age = Math.max(0, now - (bookmark.dateAdded ?? now)) / YEAR;
  const lastUsed = Math.max(bookmark.dateLastUsed ?? 0, record?.openedAt ?? 0);
  const base = 1 + Math.min(age, 10);
  if (!lastUsed) return base * 3;
  return base * Math.min(1, Math.max(0.05, (now - lastUsed) / YEAR));
}

const lastSeen = (record) => Math.max(record?.shownAt ?? 0, record?.skippedAt ?? 0);

/**
 * Pick the next bookmark, or null when there are none.
 * `history` maps a bookmark ID to { shownAt, skippedAt, openedAt, ask }.
 */
export function pick(bookmarks, history, { now, random = Math.random, excludeId } = {}) {
  const others = bookmarks.filter((b) => b.id !== excludeId);
  if (!others.length) return bookmarks[0] ?? null;

  // Rest the recently shown ones, but never more than half of a small collection.
  const recent = new Set(
    others
      .filter((b) => history[b.id]?.shownAt)
      .sort((a, b) => history[b.id].shownAt - history[a.id].shownAt)
      .slice(0, Math.min(MAX_RECENT, Math.floor(others.length / 2)))
      .map((b) => b.id),
  );
  const fresh = others.filter(
    (b) => !recent.has(b.id) && !(now - (history[b.id]?.skippedAt ?? -Infinity) < SKIP_FOR),
  );
  if (!fresh.length) {
    return others.reduce((a, b) => (lastSeen(history[b.id]) < lastSeen(history[a.id]) ? b : a));
  }

  const weights = fresh.map((b) => weight(b, history[b.id], now));
  let point = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < fresh.length; i++) {
    point -= weights[i];
    if (point < 0) return fresh[i];
  }
  return fresh.at(-1);
}

/** The most recently opened bookmark we have not asked about yet, or null. */
export function pickFollowUp(bookmarks, history) {
  return bookmarks
    .filter((b) => history[b.id]?.ask)
    .sort((a, b) => history[b.id].openedAt - history[a.id].openedAt)[0] ?? null;
}

export const siteOf = (url) => new URL(url).hostname.replace(/^www\./, '');

export const yearsSince = (then, now) => Math.max(0, Math.floor((now - (then ?? now)) / YEAR));

export const ribbonLength = (years) => Math.min(52, 16 + years * 6);

/** "Saved 2 years ago in Essays" */
export function savedLine({ dateAdded, folder }, now) {
  const where = folder ? ` in ${folder}` : '';
  if (!dateAdded) return `Saved${where}`;
  const days = Math.max(0, Math.floor((now - dateAdded) / DAY));
  const years = yearsSince(dateAdded, now);
  const count = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  const age =
    years ? count(years, 'year')
    : days >= 30 ? count(Math.min(11, Math.floor(days / 30)), 'month')
    : days ? count(days, 'day')
    : 'today';
  return `Saved ${age}${where}`;
}
