import { getBookmarkTree, getHistory, removeBookmark, updateHistory } from './lib/browser.js';
import { nextPhoto, prepareNextPhoto } from './lib/photos.js';
import { flatten, pick, pickFollowUp, ribbonLength, savedLine, siteOf, yearsSince } from './lib/pick.js';
import { cornerForFirstPaint, loadSettings } from './lib/settings.js';
import { themeFor } from './lib/theme.js';

const UNDO_SECONDS = 5;
const $ = (id) => document.getElementById(id);

// --- Wallpaper -------------------------------------------------------------

function applyTheme(theme) {
  for (const [name, value] of Object.entries(theme)) {
    document.documentElement.style.setProperty(`--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value);
  }
}

function externalLink(text, href) {
  const a = document.createElement('a');
  a.textContent = text;
  a.href = href;
  return a;
}

async function showWallpaper(photo) {
  const image = $('wallpaper');
  let offline = false;
  image.src = photo.src;
  try {
    await image.decode();
    image.classList.add('is-ready');
    $('credit').replaceChildren(
      'Photo by ', externalLink(photo.author.name, photo.author.link),
      ' on ', externalLink(photo.source.name, photo.source.link),
    );
  } catch {
    offline = true;
    image.hidden = true;
    $('credit').textContent = "Wallpaper couldn't load. It will try again on your next tab.";
  }
  await prepareNextPhoto({ offline });
}

// --- Card ------------------------------------------------------------------

let bookmarks = [];
let current = null; // the bookmark on the card
let view = null; // 'bookmark', 'followup', 'deleting' or 'empty'
let cancelDeletion = () => {};

/** Fill the card from a template. All bookmark text goes in through textContent. */
function render(name, { text = {}, actions = {}, focus } = {}) {
  view = name;
  const content = $(`tpl-${name}`).content.cloneNode(true);
  for (const [key, value] of Object.entries(text)) {
    const node = content.querySelector(`[data-text="${key}"]`);
    node.textContent = value ?? '';
    node.hidden = !value;
  }
  for (const [key, run] of Object.entries(actions)) {
    content.querySelector(`[data-action="${key}"]`).addEventListener('click', run);
  }
  $('content').replaceChildren(content);
  $('content').inert = false;

  const hasRibbon = name === 'bookmark' || name === 'followup';
  $('ribbon').hidden = !hasRibbon;
  if (hasRibbon) {
    const length = ribbonLength(yearsSince(current.dateAdded, Date.now()));
    $('ribbon').style.setProperty('--ribbon-length', `${length}px`);
  }
  $('card').hidden = false;
  // Only after a click or key press: a fresh tab leaves focus in the address bar.
  if (focus) $('content').querySelector(`[data-action="${focus}"]`)?.focus();
}

function renderBookmark({ focus, error } = {}) {
  render('bookmark', {
    text: { site: siteOf(current.url), title: current.title, saved: savedLine(current, Date.now()), error },
    actions: { skip, delete: startDeletion },
    focus,
  });
  const read = $('content').querySelector('[data-action="read"]');
  read.href = current.url;
  read.addEventListener('click', open);
  read.addEventListener('auxclick', (event) => event.button === 1 && open(event));
}

function renderFollowUp({ focus, error } = {}) {
  render('followup', {
    text: { title: current.title, error },
    actions: { delete: startDeletion, keep: () => showNext({ focus: 'read' }) },
    focus,
  });
}

function renderEmpty() {
  const keys = navigator.platform.startsWith('Mac') ? 'Cmd+D' : 'Ctrl+D';
  render('empty', { text: { hint: `Save a page with ${keys}, or include more of your bookmark folders.` } });
}

async function showNext({ focus } = {}) {
  $('content').inert = true; // no second click while the next one loads; render() lifts it
  const history = await getHistory();
  current = pick(bookmarks, history, { now: Date.now(), excludeId: current?.id });
  if (!current) return renderEmpty();
  renderBookmark({ focus });
  await remember(current.id, { shownAt: Date.now() });
}

const remember = (id, facts) =>
  updateHistory((history) => { history[id] = { ...history[id], ...facts }; });

// --- Actions ---------------------------------------------------------------

async function open(event) {
  const { id, url } = current;
  const opened = () => remember(id, { openedAt: Date.now(), ask: true });
  const newTab = event.button === 1 || event.ctrlKey || event.metaKey || event.shiftKey;
  if (newTab) return opened(); // the browser follows the link itself
  event.preventDefault();
  // Save first, or leaving the page could lose it. A storage error must not block the link.
  await opened().catch(console.error);
  location.assign(url);
}

async function skip() {
  $('content').inert = true;
  await remember(current.id, { skippedAt: Date.now() });
  await showNext({ focus: 'skip' });
}

function startDeletion() {
  const bookmark = current;
  const goBack = view === 'followup' ? renderFollowUp : renderBookmark;
  const endsAt = Date.now() + UNDO_SECONDS * 1000;
  const countdown = () => {
    const left = Math.max(1, Math.ceil((endsAt - Date.now()) / 1000));
    return `Deleting in ${left} second${left === 1 ? '' : 's'}`;
  };

  // The timer lives in this page, so closing the tab cancels the deletion.
  const timer = setInterval(() => {
    if (Date.now() < endsAt) {
      $('content').querySelector('[data-text="countdown"]').textContent = countdown();
      return;
    }
    stop();
    finishDeletion(bookmark, goBack);
  }, 200);
  const stop = () => {
    clearInterval(timer);
    cancelDeletion = () => {};
    $('status').textContent = '';
  };
  cancelDeletion = () => {
    stop();
    goBack({ focus: 'delete' });
  };

  render('deleting', {
    text: { countdown: countdown(), title: bookmark.title },
    actions: { undo: () => cancelDeletion() },
    focus: 'undo',
  });
  // Announced once; a live countdown would interrupt a screen reader every second.
  $('status').textContent = `Deleting in ${UNDO_SECONDS} seconds. Press Undo to keep it.`;
}

async function finishDeletion(bookmark, goBack) {
  // Undo is no longer possible once removal begins.
  const undo = $('content').querySelector('[data-action="undo"]');
  const hadFocus = undo === document.activeElement;
  undo.disabled = true;
  try {
    await removeBookmark(bookmark.id);
  } catch (error) {
    console.error(error);
    return goBack({ focus: 'delete', error: "This bookmark couldn't be deleted." });
  }
  bookmarks = bookmarks.filter((b) => b.id !== bookmark.id);
  await updateHistory((history) => { delete history[bookmark.id]; });
  await showNext({ focus: hadFocus ? 'read' : undefined });
}

// --- Start -----------------------------------------------------------------

async function start() {
  const [tree, settings] = await Promise.all([getBookmarkTree(), loadSettings()]);
  $('corners').dataset.corner = settings.corner;
  bookmarks = flatten(tree, settings.folders);
  current = pickFollowUp(bookmarks, await getHistory());
  if (!current) return showNext();
  renderFollowUp();
  // Ask once per opening, answered or not.
  await remember(current.id, { ask: false, shownAt: Date.now() });
}

// Leaving the page also cancels: the browser may keep it frozen and resume the timer on Back.
addEventListener('pagehide', () => cancelDeletion());
addEventListener('pageshow', (event) => { if (event.persisted) start(); });

$('corners').dataset.corner = cornerForFirstPaint();
const photo = nextPhoto();
applyTheme(themeFor(photo.color));
showWallpaper(photo);
start();
