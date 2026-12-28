import test from 'node:test';
import assert from 'node:assert/strict';
import { flatten, pick, pickFollowUp, ribbonLength, savedLine, siteOf, weight } from '../extension/lib/pick.js';

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 28);
const ago = (days) => now - days * DAY;
const link = (id, extra = {}) => ({ id, title: `T${id}`, url: `https://example.com/${id}`, dateAdded: ago(400), ...extra });

const tree = [{
  id: '0', title: '', children: [
    { id: '1', parentId: '0', title: 'Bookmarks bar', children: [link('10'), { id: '11', title: 'Sub', children: [link('12')] }] },
    { id: '2', parentId: '0', title: 'Other bookmarks', children: [
      link('20'),
      link('21', { title: '  ' }),
      { ...link('22'), url: 'javascript:alert(1)' },
      { ...link('23'), url: 'chrome://settings' },
      { ...link('24'), url: 'file:///c:/x' },
      { id: '25', title: 'Essays', children: [link('26')] },
      { id: '27', title: 'Empty', children: [] },
    ] },
    { id: '3', parentId: '0', title: 'Managed', unmodifiable: 'managed', children: [link('30')] },
  ],
}];

test('flatten skips the bar, non-web links and managed bookmarks', () => {
  assert.deepEqual(flatten(tree).map((b) => b.id), ['20', '21', '26']);
});

test('flatten can include the bookmarks bar', () => {
  assert.deepEqual(flatten(tree, { includeBookmarksBar: true }).map((b) => b.id), ['10', '12', '20', '21', '26']);
});

test('flatten finds the bar by folderType whatever its ID', () => {
  const t = [{ id: '0', children: [{ id: '77', folderType: 'bookmarks-bar', children: [link('a')] }, { id: '1', parentId: '0', folderType: 'other', children: [link('b')] }] }];
  assert.deepEqual(flatten(t).map((b) => b.id), ['b']);
});

test('flatten names the folder and falls back to the URL for a blank title', () => {
  const [, untitled, essay] = flatten(tree);
  assert.equal(untitled.title, 'https://example.com/21');
  assert.equal(essay.folder, 'Essays');
});

test('weight favours old and never-opened bookmarks', () => {
  const w = (extra, record) => weight(link('x', extra), record, now);
  assert.ok(w({ dateAdded: ago(3000) }) > w({ dateAdded: ago(30) }));
  assert.ok(w({}) > w({ dateLastUsed: ago(300) }));
  assert.ok(w({ dateLastUsed: ago(300) }) > w({ dateLastUsed: ago(1) }));
  assert.ok(w({}) > w({}, { openedAt: ago(1) }));
  assert.ok(w({ dateAdded: undefined }) > 0);
  assert.ok(w({ dateAdded: now + DAY, dateLastUsed: now + DAY }) > 0);
});

test('pick handles no bookmarks and one bookmark', () => {
  assert.equal(pick([], {}, { now }), null);
  assert.equal(pick([link('a')], {}, { now, excludeId: 'a' }).id, 'a');
});

test('pick never repeats the current, recent or skipped bookmark while others remain', () => {
  const all = ['a', 'b', 'c', 'd', 'e'].map((id) => link(id));
  const history = { b: { shownAt: ago(1) }, c: { shownAt: ago(2) }, d: { skippedAt: ago(3) } };
  for (let r = 0; r < 1; r += 0.01) {
    assert.equal(pick(all, history, { now, random: () => r, excludeId: 'a' }).id, 'e');
  }
});

test('a skip expires', () => {
  const all = [link('a'), link('b')];
  assert.equal(pick(all, { b: { skippedAt: ago(20) } }, { now, excludeId: 'a' }).id, 'b');
});

test('when everything was skipped, the one seen longest ago comes back', () => {
  const all = ['a', 'b', 'c'].map((id) => link(id));
  const history = { a: { skippedAt: ago(1) }, b: { skippedAt: ago(5) }, c: { skippedAt: ago(2) } };
  assert.equal(pick(all, history, { now }).id, 'b');
});

test('pick is weighted, not uniform', () => {
  const all = [link('old', { dateAdded: ago(3650) }), link('new', { dateAdded: ago(1), dateLastUsed: ago(1) })];
  let old = 0;
  for (let i = 0; i < 1000; i++) old += pick(all, {}, { now, random: () => (i + 0.5) / 1000 }).id === 'old';
  assert.ok(old > 950 && old < 1000, `old picked ${old} times`);
});

test('follow-up is the latest opened bookmark that still needs asking', () => {
  const all = ['a', 'b', 'c'].map((id) => link(id));
  const history = {
    a: { openedAt: ago(3), ask: true }, b: { openedAt: ago(2), ask: true },
    c: { openedAt: ago(1), ask: false }, gone: { openedAt: now, ask: true },
  };
  assert.equal(pickFollowUp(all, history).id, 'b');
  assert.equal(pickFollowUp(all, {}), null);
});

test('text helpers', () => {
  const saved = (days) => savedLine({ dateAdded: ago(days), folder: 'Essays' }, now);
  assert.equal(saved(0), 'Saved today in Essays');
  assert.equal(saved(1), 'Saved 1 day ago in Essays');
  assert.equal(saved(45), 'Saved 1 month ago in Essays');
  assert.equal(saved(364), 'Saved 11 months ago in Essays');
  assert.equal(saved(800), 'Saved 2 years ago in Essays');
  assert.equal(savedLine({ folder: '' }, now), 'Saved');
  assert.equal(siteOf('https://www.example.com/a'), 'example.com');
  assert.deepEqual([0, 1, 6, 20].map(ribbonLength), [16, 22, 52, 52]);
});
