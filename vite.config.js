import path from 'node:path';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// Hold the first paint until the script has set the photo's colour.
const blockFirstPaint = {
  name: 'block-first-paint',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace(/<script type="module"(?=[^>]*src="[^"]*newtab)/, '<script type="module" blocking="render"'),
  },
};

export default defineConfig({
  root: 'extension',
  base: './',
  plugins: [tailwindcss(), blockFirstPaint],
  server: { open: '/newtab.html' },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'chrome111',
    modulePreload: { polyfill: false },
    rollupOptions: { input: ['newtab.html', 'options.html'].map((page) => path.resolve(import.meta.dirname, 'extension', page)) },
  },
});
