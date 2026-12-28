// Development stand-in for chrome.*. Bookmarks reset on reload; history is kept
// in sessionStorage so the follow-up can be tried. Open newtab.html?empty for no bookmarks.

const YEAR = 365.25 * 86_400_000;
const link = (id, years, title, url) => ({ id, title, url, dateAdded: Date.now() - years * YEAR });

const essays = { id: '100', title: 'Essays', children: [
  link('101', 6.2, 'Reality has a surprising amount of detail', 'https://johnsalvatier.org/blog/2017/reality-has-a-surprising-amount-of-detail'),
  link('102', 1.1, 'How to Do Great Work', 'https://paulgraham.com/greatwork.html'),
] };
const programming = { id: '200', title: 'Programming', children: [
  link('201', 3.4, 'The Grug Brained Developer', 'https://grugbrain.dev/'),
  link('202', 5.3, 'Teach Yourself Programming in Ten Years', 'https://norvig.com/21-days.html'),
  link('203', 0.3, 'A deliberately long title that keeps going well past the point where anyone would stop reading, to check that it is cut after three lines', 'https://example.com/long'),
  link('204', 0, '<img src=x onerror=alert(1)> is shown as text', 'https://example.com/markup'),
  { id: '210', title: 'Databases', children: [link('211', 4.1, 'Use The Index, Luke', 'https://use-the-index-luke.com/')] },
] };

const empty = new URLSearchParams(location.search).has('empty');
const folders = empty ? [] : [essays, programming];
const tree = [{ id: '0', title: '', children: [
  { id: '1', parentId: '0', title: 'Bookmarks bar', children: [link('10', 2, 'Mail', 'https://mail.example.com/')] },
  { id: '2', parentId: '0', title: 'Other bookmarks', children: folders },
] }];

const parentOf = (id) => folders.find((folder) => folder.children.some((b) => b.id === id));

const area = {
  get: async (key) => ({ [key]: JSON.parse(sessionStorage.getItem(key)) ?? undefined }),
  set: async (values) => {
    for (const [key, value] of Object.entries(values)) sessionStorage.setItem(key, JSON.stringify(value));
  },
};

export const mock = {
  bookmarks: {
    getTree: async () => structuredClone(tree),
    get: async (id) => {
      if (!parentOf(id)) throw new Error("Can't find bookmark for id.");
      return [{ id }];
    },
    remove: async (id) => {
      const folder = parentOf(id);
      if (!folder) throw new Error("Can't find bookmark for id.");
      folder.children = folder.children.filter((b) => b.id !== id);
    },
  },
  storage: { local: area, sync: area },
};
