// Which bookmark folders the card picks from. Pure functions.
//
// `choices` maps a folder ID to true or false. A folder without a choice follows
// the folder it is in; at the top, only the bookmarks bar starts switched off.

export const isWebUrl = (url) => /^https?:\/\//i.test(url ?? '');

// `folderType` needs Chrome 134+. Before that the bar always has the ID "1".
const isBookmarksBar = (node) =>
  node.folderType ? node.folderType === 'bookmarks-bar' : node.id === '1' && node.parentId === '0';

export const isOn = (node, choices, parentOn) => choices[node.id] ?? (isBookmarksBar(node) ? false : parentOn);

/**
 * The folders that hold web links, nested as in the browser:
 * { id, title, isBar, on, total, picked, folders }, where `total` counts the links
 * inside, subfolders included, and `picked` those that may be shown.
 */
export function listFolders(tree, choices = {}) {
  const visit = (node, parentOn) => {
    const on = isOn(node, choices, parentOn);
    const children = node.children ?? [];
    const own = children.filter((child) => !child.unmodifiable && isWebUrl(child.url)).length;
    const folders = children
      .filter((child) => child.url === undefined && !child.unmodifiable)
      .map((child) => visit(child, on))
      .filter((folder) => folder.total);
    const sum = (key, start) => folders.reduce((n, folder) => n + folder[key], start);
    return {
      id: node.id, title: node.title?.trim() || 'Unnamed folder', isBar: isBookmarksBar(node), on,
      total: sum('total', own), picked: sum('picked', on ? own : 0), folders,
    };
  };
  return tree.flatMap((root) => visit(root, true).folders);
}

/** New choices with a folder, and everything inside it, switched on or off. */
export function chooseFolder(tree, choices, id, on) {
  const next = { ...choices };
  const visit = (node, inside) => {
    if (inside) delete next[node.id];
    for (const child of node.children ?? []) visit(child, inside || node.id === id);
  };
  for (const root of tree) visit(root, false);
  next[id] = on;
  return next;
}
