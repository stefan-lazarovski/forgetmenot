import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseFolder, listFolders } from '../extension/lib/folders.js';
import { flatten } from '../extension/lib/pick.js';

const link = (id, url = `https://example.com/${id}`) => ({ id, title: id, url });
const folder = (id, ...children) => ({ id, title: `F${id}`, children });
const tree = [{ id: '0', title: '', children: [
  { ...folder('1', link('mail'), folder('11', link('later'))), parentId: '0' },
  { ...folder('2', link('loose'), folder('21', link('a'), link('b'), folder('22', link('c'))), folder('23', link('x', 'javascript:0'))), parentId: '0' },
  { ...folder('3', link('managed')), parentId: '0', unmodifiable: 'managed' },
] }];
const shown = (choices) => flatten(tree, choices).map((b) => b.id);
const pickedIn = (folders) => folders.reduce((n, f) => n + f.picked, 0);

test('lists folders that hold web links, nested, with counts', () => {
  const [bar, other, ...rest] = listFolders(tree);
  assert.deepEqual(rest, []);
  assert.deepEqual([bar.isBar, bar.on, bar.total, bar.picked], [true, false, 2, 0]);
  assert.deepEqual([other.isBar, other.on, other.total, other.picked], [false, true, 4, 4]);
  assert.deepEqual(other.folders.map((f) => f.id), ['21']);
});

test('one folder on the bar can be included without the bar', () => {
  const choices = chooseFolder(tree, {}, '11', true);
  assert.deepEqual(shown(choices), ['later', 'loose', 'a', 'b', 'c']);
  assert.equal(listFolders(tree, choices)[0].picked, 1);
});

test('switching a folder off covers its subfolders, which can be switched back on', () => {
  const off = chooseFolder(tree, {}, '21', false);
  assert.deepEqual(shown(off), ['loose']);
  assert.deepEqual(shown(chooseFolder(tree, off, '22', true)), ['loose', 'c']);
});

test('choosing a folder overrides earlier choices inside it, and only there', () => {
  const choices = { 22: false, 11: true };
  assert.deepEqual(chooseFolder(tree, choices, '2', true), { 2: true, 11: true });
  assert.deepEqual(choices, { 22: false, 11: true }, 'the input is unchanged');
});

test('the counts always match what the card picks from', () => {
  for (const choices of [{}, { 1: true }, { 2: false }, { 2: false, 22: true }, { 21: false, 11: true }, { gone: true }]) {
    assert.equal(pickedIn(listFolders(tree, choices)), shown(choices).length, JSON.stringify(choices));
  }
});
