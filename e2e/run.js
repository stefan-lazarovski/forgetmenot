// Loads dist/ into installed Chrome and drives it. Every scenario gets its own
// temporary profile, so real bookmarks are never involved.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';

const dist = path.resolve('dist');
const server = createServer((_, res) => res.setHeader('content-type', 'text/html').end('<title>Saved page</title>ok'));
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const site = `http://127.0.0.1:${server.address().port}`;

// A second build that points at a made-up photo list; requests to it are answered below.
const photoHost = 'https://photos.test';
const onlineDist = await mkdtemp(path.join(tmpdir(), 'bookmark-e2e-build-'));
await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', onlineDist, '--emptyOutDir'], {
  env: { ...process.env, VITE_PHOTOS_URL: `${photoHost}/photos.json` },
});
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function withExtension(run, { build = dist, prepare } = {}) {
  const profile = await mkdtemp(path.join(tmpdir(), 'bookmark-e2e-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: ['--enable-unsafe-extension-debugging'],
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  try {
    await prepare?.(context);
    const cdp = await context.browser().newBrowserCDPSession();
    await cdp.send('Extensions.loadUnpacked', { path: build });
    const errors = [];
    const newTab = async () => {
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error));
      await page.goto('chrome://newtab/');
      await page.locator('#card:not([hidden])').waitFor();
      return page;
    };
    const admin = await newTab(); // used to seed and inspect bookmarks
    const seed = (links) => admin.evaluate(async (links) => {
      for (const { parentId = '2', title, url } of links) await chrome.bookmarks.create({ parentId, title, url });
    }, links);
    const titles = () => admin.evaluate(async () => {
      const list = [];
      const visit = (node) => { if (node.url) list.push(node.title); node.children?.forEach(visit); };
      (await chrome.bookmarks.getTree()).forEach(visit);
      return list;
    });
    await run({ context, newTab, seed, titles, admin });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
}

const heading = (page) => page.locator('#content h2').textContent();
const press = (page, name) => page.locator(`[data-action="${name}"]`).click();
const focused = (page) => page.evaluate(() => document.activeElement?.dataset.action);
const links = (...names) => names.map((title) => ({ title, url: `${site}/${title}` }));

const scenarios = {
  'skip moves on, and unwanted links never appear': async ({ newTab, seed }) => {
    await seed([
      ...links('A', 'B', 'C', 'D'),
      { parentId: '1', title: 'On the bar', url: `${site}/bar` },
      { title: 'Script', url: 'javascript:void(0)' },
    ]);
    const page = await newTab();
    const font = await page.locator('#content h2').evaluate((node) => getComputedStyle(node).fontFamily);
    assert.match(font, /^"Schibsted Grotesk"/, "Chrome's own extension font won");
    let previous = await heading(page);
    for (let i = 0; i < 12; i++) {
      await press(page, 'skip');
      await page.waitForFunction((old) => document.querySelector('#content h2').textContent !== old, previous);
      previous = await heading(page);
      assert.ok('ABCD'.includes(previous), previous);
      assert.equal(await focused(page), 'skip');
    }
  },

  'read opens the link, then the follow-up is asked once': async ({ newTab, seed, titles }) => {
    await seed(links('A', 'B', 'C'));
    const page = await newTab();
    const title = await heading(page);
    await press(page, 'read');
    await page.waitForURL(`${site}/${title}`);

    const second = await newTab();
    assert.equal(await heading(second), 'Done with it?');
    assert.equal(await second.locator('[data-text="title"]').textContent(), title);
    await press(second, 'keep');
    await second.locator('[data-action="skip"]').waitFor();
    assert.notEqual(await heading(second), title);

    const third = await newTab();
    assert.notEqual(await heading(third), 'Done with it?');
    assert.deepEqual((await titles()).sort(), ['A', 'B', 'C']);
  },

  'undo keeps the bookmark; waiting removes only that one': async ({ newTab, seed, titles }) => {
    await seed(links('A', 'B', 'C'));
    const page = await newTab();
    const title = await heading(page);
    await press(page, 'delete');
    assert.equal(await heading(page), 'Deleting in 5 seconds');
    assert.equal(await focused(page), 'undo');
    await sleep(1500);
    assert.match(await heading(page), /^Deleting in [34] seconds$/);
    await press(page, 'undo');
    assert.equal(await heading(page), title);
    assert.equal(await focused(page), 'delete');
    await sleep(5000);
    assert.equal((await titles()).length, 3);

    await press(page, 'delete');
    await sleep(4000);
    assert.equal((await titles()).length, 3, 'removed before the undo period ended');
    await page.locator('[data-action="skip"]').waitFor({ timeout: 4000 });
    assert.deepEqual((await titles()).sort(), ['A', 'B', 'C'].filter((t) => t !== title));
    assert.notEqual(await heading(page), title);
  },

  'closing or leaving the tab cancels the deletion': async ({ newTab, seed, titles }) => {
    await seed(links('A', 'B'));
    const closed = await newTab();
    await press(closed, 'delete');
    await sleep(500);
    await closed.close();

    const left = await newTab();
    await press(left, 'delete');
    await left.goto(`${site}/elsewhere`);
    await sleep(500);
    await left.goBack();
    await sleep(6500);
    assert.equal((await titles()).length, 2);
    assert.equal(await left.locator('[data-action="undo"]').count(), 0);
  },

  'follow-up can delete, and the last deletion leaves the empty card': async ({ newTab, seed, titles }) => {
    await seed([{ title: '<img src=x onerror=alert(1)>', url: `${site}/only` }]);
    const page = await newTab();
    assert.equal(await heading(page), '<img src=x onerror=alert(1)>');
    await page.locator('[data-action="read"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(`${site}/only`);
    const second = await newTab();
    await press(second, 'delete');
    await press(second, 'undo');
    assert.equal(await heading(second), 'Done with it?');
    await press(second, 'delete');
    await second.getByText('No bookmarks here yet').waitFor({ timeout: 8000 });
    assert.deepEqual(await titles(), []);
  },

  'a bookmark already deleted elsewhere is not an error': async ({ newTab, seed, titles, admin }) => {
    await seed(links('A', 'B'));
    const page = await newTab();
    const title = await heading(page);
    await press(page, 'delete');
    await admin.evaluate(async (title) => {
      const [found] = await chrome.bookmarks.search({ title });
      await chrome.bookmarks.remove(found.id);
    }, title);
    await page.locator('[data-action="skip"]').waitFor({ timeout: 8000 });
    assert.equal((await titles()).length, 1);
  },

  'settings: corner and folders are saved and used by new tabs': async ({ context, newTab, seed, admin }) => {
    await seed([{ title: 'On the bar', parentId: '1', url: `${site}/bar` }]);
    await admin.evaluate(async (site) => {
      const parent = await chrome.bookmarks.create({ parentId: '2', title: 'Parent <b>' });
      const child = await chrome.bookmarks.create({ parentId: parent.id, title: 'Child' });
      await chrome.bookmarks.create({ parentId: parent.id, title: 'P', url: `${site}/P` });
      await chrome.bookmarks.create({ parentId: child.id, title: 'C', url: `${site}/C` });
    }, site);
    const page = await newTab();
    await page.locator('#settings').click();
    await page.waitForURL(/options\.html$/);
    const box = (name) => page.getByRole('checkbox', { name });
    const state = (name) => box(name).evaluate((node) => (node.indeterminate ? 'mixed' : node.checked));
    const settled = (name, wanted) => assert.doesNotReject(page.waitForFunction(([name, wanted]) => {
      const row = [...document.querySelectorAll('.folder')].find((r) => r.textContent.includes(name));
      const input = row.querySelector('input');
      return (input.indeterminate ? 'mixed' : input.checked) === wanted;
    }, [name, wanted], { timeout: 3000 }));
    const stored = () => page.evaluate(async () => [
      Object.values((await chrome.storage.local.get('folders')).folders ?? {}), (await chrome.storage.sync.get('corner')).corner,
    ]);
    await box('Parent').waitFor();
    assert.equal(await state('Bookmarks bar'), false);
    assert.equal(await state('Child'), true);

    await box('Child').click();
    await settled('Parent <b>', 'mixed');
    await page.getByText('1 of 2 links').first().waitFor();
    await page.getByRole('radio', { name: 'Bottom left' }).check();
    await page.waitForFunction(async () => (await chrome.storage.sync.get('corner')).corner === 'left');
    assert.deepEqual(await stored(), [[false], 'left']);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/settings.png`, fullPage: true });

    const left = await newTab();
    assert.equal(await heading(left), 'P');
    assert.ok((await left.locator('#card').boundingBox()).x < 100);
    if (process.env.SHOTS) {
      await left.locator('#wallpaper.is-ready').waitFor();
      await sleep(600);
      await left.screenshot({ path: `${process.env.SHOTS}/left.png` });
    }
    // A corner changed on another device: the local copy is stale, the synced one wins.
    await left.evaluate(() => localStorage.setItem('corner', 'right'));
    const corrected = await newTab();
    assert.ok((await corrected.locator('#card').boundingBox()).x < 100);

    await page.reload();
    await box('Parent').waitFor();
    assert.equal(await page.getByRole('radio', { name: 'Bottom left' }).isChecked(), true);
    assert.equal(await state('Parent'), 'mixed');
    await box('Parent').click();
    await settled('Child', true);
    await box('Child').click();
    await settled('Other bookmarks', 'mixed');
    await box('Parent').click();
    await settled('Other bookmarks', true);
    // Nothing picked inside means the folder around it is not ticked either.
    await box('Parent').click();
    await settled('Other bookmarks', false);
    await box('Other bookmarks').click();
    await settled('Child', true);
    await box('Other bookmarks').click();
    await page.getByText('No folders are ticked').waitFor();

    const empty = await newTab();
    assert.equal(await heading(empty), 'No bookmarks here yet');
    if (process.env.SHOTS) await empty.screenshot({ path: `${process.env.SHOTS}/empty.png` });
    await empty.getByRole('link', { name: 'Choose folders' }).click();
    await empty.getByRole('checkbox', { name: 'Bookmarks bar' }).click();
    await empty.getByText('No folders are ticked').waitFor({ state: 'hidden' });
    await empty.getByRole('link', { name: 'Back to new tab' }).click();
    await empty.locator('#card:not([hidden])').waitFor();
    assert.equal(await heading(empty), 'On the bar');
  },
};

const online = { list: 0, down: false };
const image = await readFile('extension/public/photos/peaks.webp');
const onlinePhoto = (id) => ({
  id, color: '#c3d3da', src: `${photoHost}/${id}.webp`,
  author: { name: `Author ${id}`, link: 'https://unsplash.com/@a' }, source: { name: 'Unsplash', link: 'https://unsplash.com/' },
});
const servePhotos = (context) => context.route(`${photoHost}/**`, (route) => {
  if (online.down) return route.abort();
  const headers = { 'access-control-allow-origin': '*' };
  if (!route.request().url().endsWith('/photos.json')) return route.fulfill({ body: image, contentType: 'image/webp', headers });
  online.list++;
  return route.fulfill({ json: { photos: ['one', 'two', 'three', 'four'].map(onlinePhoto) }, headers });
});

const credit = (page) => page.locator('#credit').textContent();
/** Wait until the next tab's photo has been chosen, and comes from `prefix`. */
const prepared = (page, prefix, current) => page.waitForFunction(([prefix, current]) => {
  const next = JSON.parse(localStorage.getItem('nextPhoto'));
  return next?.src.startsWith(prefix) && !current?.includes(next.author.name);
}, [prefix, current], { timeout: 8000 });

async function onlinePhotos({ newTab, admin }) {
  // The seeding tab showed a bundled photo and prepared an online one.
  await prepared(admin, photoHost);
  const first = await newTab();
  await first.locator('#wallpaper.is-ready').waitFor();
  assert.match(await credit(first), /^Photo by Author \w+ on Unsplash$/);
  await prepared(first, photoHost, await credit(first));
  const second = await newTab();
  await second.locator('#wallpaper.is-ready').waitFor();
  assert.notEqual(await credit(second), await credit(first));
  assert.equal(online.list, 1, 'the list is cached');

  await prepared(second, photoHost, await credit(second));
  online.down = true;
  await second.evaluate((photo) => localStorage.setItem('nextPhoto', JSON.stringify(photo)), onlinePhoto('not-preloaded'));
  const offline = await newTab();
  await offline.getByText("Wallpaper couldn't load").waitFor();
  await prepared(offline, 'photos/');
  const recovered = await newTab();
  await recovered.locator('#wallpaper.is-ready').waitFor();
  assert.doesNotMatch(await credit(recovered), /Unsplash/);
}

// Three browsers at a time: quick, without swamping the machine.
const queue = [
  ...Object.entries(scenarios),
  ['online photos rotate, are cached, and fall back when offline', onlinePhotos, { build: onlineDist, prepare: servePhotos }],
];
let failed = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let next; (next = queue.shift()); ) {
    const [name, run, options] = next;
    try {
      await withExtension(run, options);
      console.log(`ok    ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${name}\n${error.stack}`);
    }
  }
}));
server.close();
await rm(onlineDist, { recursive: true, force: true });
process.exitCode = failed ? 1 : 0;
