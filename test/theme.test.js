import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_CONTRAST, blend, contrast, themeFor } from '../extension/lib/theme.js';

const numbers = (value) => value.match(/[\d.]+/g).map(Number);
const isDarkGlass = (t) => numbers(t.glass)[0] < 128;

test('a missing or invalid colour gives the dusk set', () => {
  for (const bad of [undefined, null, '', 'red', '#12']) assert.equal(themeFor(bad).ribbon, '#f4a981');
});

test('the three worked examples get the right kind of glass', () => {
  assert.ok(isDarkGlass(themeFor('#3f4a6b')));
  assert.ok(isDarkGlass(themeFor('#2f4a3c')));
  assert.ok(!isDarkGlass(themeFor('#c3d3da')));
});

test('text passes 4.5:1 for every photo colour, whatever is behind the card', () => {
  const steps = [0, 32, 64, 96, 128, 160, 192, 224, 255];
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    const t = themeFor(hex);
    const [gr, gg, gb, alpha] = numbers(t.glass);
    for (const behind of [[0, 0, 0], [255, 255, 255], [r, g, b]]) {
      const surface = blend([gr, gg, gb], alpha, behind);
      for (const key of ['text', 'muted']) {
        const ratio = contrast(numbers(t[key]), surface);
        assert.ok(ratio >= MIN_CONTRAST, `${hex} ${key} over ${behind}: ${ratio.toFixed(2)}`);
      }
    }
    assert.ok(contrast(numbers(t.buttonText), numbers(t.button)) >= MIN_CONTRAST, `${hex} button`);
    assert.ok(alpha <= 0.92, `${hex} glass is nearly solid: ${alpha}`);
  }
});
