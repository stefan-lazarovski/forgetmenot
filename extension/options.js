import { getBookmarkTree, updateFolderChoices } from './lib/browser.js';
import { chooseFolder, listFolders } from './lib/folders.js';
import { loadSettings, saveCorner } from './lib/settings.js';

const $ = (id) => document.getElementById(id);
const rows = new Map(); // folder ID -> its row

let tree = [];
let settings;

function addRow(folder, depth) {
  const row = $('tpl-folder').content.cloneNode(true).firstElementChild;
  row.style.setProperty('--depth', Math.min(depth, 6));
  row.querySelector('[data-text="title"]').textContent = folder.title;
  row.querySelector('input').addEventListener('change', (event) => {
    const on = event.target.checked;
    save(async () => {
      settings.folders = await updateFolderChoices((choices) => chooseFolder(tree, choices, folder.id, on));
    });
  });
  rows.set(folder.id, row);
  $('folders').append(row);
  for (const child of folder.folders) addRow(child, depth + 1);
}

function updateRow(folder) {
  const { id, isBar, total, picked, folders } = folder;
  const box = rows.get(id).querySelector('input');
  const mixed = picked > 0 && picked < total;
  box.checked = picked === total; // a click on a mixed box ticks everything
  box.indeterminate = mixed;
  const links = `${total} link${total === 1 ? '' : 's'}`;
  rows.get(id).querySelector('[data-text="count"]').textContent =
    (mixed ? `${picked} of ${links}` : links) + (isBar ? ', usually everyday sites' : '');
  folders.forEach(updateRow);
}

function show() {
  for (const input of $('corner').querySelectorAll('input')) input.checked = input.value === settings.corner;
  const folders = listFolders(tree, settings.folders);
  folders.forEach(updateRow);
  $('summary').textContent =
    !folders.length ? "You don't have any bookmarks to show yet."
    : folders.some((folder) => folder.picked) ? ''
    : 'No folders are ticked, so new tabs have no bookmark to show.';
}

/** Every change is saved at once. If saving fails, the page goes back to what is stored. */
async function save(change) {
  $('error').textContent = '';
  try {
    await change();
  } catch (error) {
    console.error(error);
    $('error').textContent = "That change couldn't be saved. Try again.";
  }
  show();
}

$('corner').addEventListener('change', (event) => {
  const corner = event.target.value;
  save(async () => {
    await saveCorner(corner);
    settings.corner = corner;
  });
});

[tree, settings] = await Promise.all([getBookmarkTree(), loadSettings()]);
for (const folder of listFolders(tree)) addRow(folder, 0);
show();
