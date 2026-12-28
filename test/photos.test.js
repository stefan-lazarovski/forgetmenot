import test from 'node:test';
import assert from 'node:assert/strict';
import { choosePhoto, isPhoto, needsRefresh } from '../extension/lib/photos.pick.js';

const photo = (id, extra) => ({
  id, color: '#123456', src: `https://images.unsplash.com/${id}`,
  author: { name: 'A', link: 'https://unsplash.com/@a' }, source: { name: 'Unsplash', link: 'https://unsplash.com/' }, ...extra,
});

test('only complete https photos are accepted', () => {
  assert.ok(isPhoto(photo('a')));
  assert.ok(isPhoto(photo('a', { color: null })));
  assert.ok(!isPhoto(null));
  assert.ok(!isPhoto(photo('a', { src: 'http://x/y' })));
  assert.ok(!isPhoto(photo('a', { author: { name: 'A', link: 'javascript:alert(1)' } })));
  assert.ok(!isPhoto(photo('a', { author: undefined })));
});

test('the list is refreshed daily, or when the address changes', () => {
  const stored = { url: 'u', fetchedAt: 1000, photos: [photo('a')] };
  assert.ok(!needsRefresh(stored, 'u', 1000 + 3_600_000));
  assert.ok(needsRefresh(stored, 'u', 1000 + 90_000_000));
  assert.ok(needsRefresh(stored, 'other', 1000));
  assert.ok(needsRefresh(undefined, 'u', 0));
});

test('recent photos are avoided, for half the list at most', () => {
  const all = ['a', 'b', 'c', 'd'].map((id) => photo(id));
  for (let r = 0; r < 1; r += 0.05) {
    assert.ok(['c', 'd'].includes(choosePhoto(all, ['a', 'b', 'c', 'd'], () => r).id));
  }
  assert.equal(choosePhoto([all[0]], ['a']).id, 'a');
});
