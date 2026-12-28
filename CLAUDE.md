# Bookmark resurfacing extension

Working title only; the name is not decided. It must not contain "Unsplash".

## What this is

A browser extension that replaces the new tab page with a full-screen wallpaper and one card in a bottom corner. The card shows one of the user's own bookmarks.

People save links and never return to them. Each new tab offers one forgotten link to read, skip or delete. The bookmark is the product; the wallpaper is the setting.

## Goals

1. Get the user to reopen links they saved and forgot.
2. Help the bookmark pile shrink, by making deletion easy once a link has been read.
3. Open instantly and look good on any wallpaper.

## Not in scope

- Thumbnails or page previews (dropped on purpose: they need access to all websites)
- Accounts, analytics, or sending bookmarks anywhere
- Search bar, clock, weather, to-do list or other dashboard widgets
- More than one bookmark at a time

## Core flow

New tab -> wallpaper -> one bookmark -> Read, Not now, or Delete.

- **Read**: open the link in the same tab and remember its bookmark ID as opened.
- **Not now**: show another bookmark. Do not show the skipped one again soon.
- **Delete**: replace the card content with "Deleting in 5 seconds" (counting down) and Undo, then remove the bookmark and show the next one.
- **Follow-up**: on the next new tab after Read, show that bookmark with "You opened this. Done with it?" and the actions Delete and Keep. Ask once per opening. Keep leaves the bookmark untouched.

A click only proves the link was opened, not read. Never delete automatically.

## Choosing a bookmark

- Read bookmarks with `chrome.bookmarks.getTree()` and flatten the folders.
- Only include `http` and `https` URLs.
- Default: every folder except the bookmarks bar, which usually holds daily-use links. Folders are selectable in settings. (Default still to be confirmed by the owner.)
- Skip nodes marked `unmodifiable`; they cannot be deleted.
- Use weighted random selection. Favour older `dateAdded` and links with no `dateLastUsed`. `dateLastUsed` is optional and needs Chrome 114+, so handle it being missing.
- Avoid repeating recently shown bookmarks.

## Deleting safely

- `chrome.bookmarks.remove(id)` has no built-in undo, and with sync on the deletion reaches the user's other devices.
- Hold the deletion until the undo period ends. If the tab closes first, do not delete.
- Use only `remove`, never `removeTree`.

## Design

- Card in the bottom right by default, bottom left as a setting. Photo credit sits in the opposite corner.
- Card content: site domain, title (3 lines maximum, then an ellipsis), folder and age ("Saved 2 years ago"), actions.
- Frosted glass with `backdrop-filter: blur()`, plus a border and shadow.
- Tint glass, border and shadow from the photo's `color` value.
- That colour describes the whole photo, not the corner behind the card. Keep the glass fairly opaque and choose light or dark text from the resulting glass colour. Text contrast must be at least 4.5:1.
- Provide a solid fallback when `backdrop-filter` is unsupported or the user prefers reduced transparency.
- Respect `prefers-reduced-motion`. All actions work by keyboard with visible focus.
- Paint the photo's colour immediately, then fade the image in. Never flash white.

### Design reference

Canvas: https://claude.ai/artifact/XR91cyU4MEmHf8j7PHN4CS (private; ask the owner for an export if you cannot open it).
The canvas wallpapers are drawn stand-ins for Unsplash photos.

- **Type**: Schibsted Grotesk 400/500/600, bundled as local font files. Title 28/34 px weight 500, letter-spacing -0.015em. Site and "Saved" line 15/20. Buttons 16 weight 600 (Read) or 500.
- **Card**: 400 px wide, 28 px padding, 22 px radius, 32 px from the window edges, 1 px border, shadow `0 24px 60px`. Blur 28 px, saturate 1.4.
- **Buttons**: at least 44 px high, 12 px radius. Read is filled; Not now and Delete are text only, with Delete pushed to the far end.
- **Ribbon**: a 16 px wide bookmark ribbon hangs from the card's top edge, 30 px from the right. It gets longer with age: `min(52, 16 + years * 6)` px. Decorative; the age is also in the text.
- **Credit and settings** share one small glass bar in the opposite corner.

| Token | Dark photo (dusk) | Pale photo (fog) | Green photo (forest) |
|---|---|---|---|
| photo | `#3f4a6b` | `#c3d3da` | `#2f4a3c` |
| glass | `rgba(30,36,62,.76)` | `rgba(240,246,247,.78)` | `rgba(16,36,28,.72)` |
| border | `rgba(214,205,232,.28)` | `rgba(255,255,255,.8)` | `rgba(205,226,190,.26)` |
| shadow | `rgba(16,20,44,.45)` | `rgba(38,66,80,.28)` | `rgba(6,20,14,.5)` |
| text | `#ffffff` | `#12262f` | `#ffffff` |
| secondary text | `#d6d9ea` | `#38505b` | `#cfdfd3` |
| ribbon | `#f4a981` | `#2c6c85` | `#e6bd55` |
| main button | `#f8dcc9`, text `#1e243e` | `#14394a`, text `#ffffff` | `#e8efcf`, text `#12281f` |

These three are worked examples. `lib/theme.js` derives the same tokens from any photo colour: keep its hue, choose dark glass for dark or mid photos and light glass for pale ones, then check contrast and adjust. If the photo colour is missing, use the dusk set.

States to build: default, follow-up, deleted with undo, no bookmarks found, and wallpaper unavailable or offline.

## Stack

- Manifest V3, plain HTML and JavaScript. No UI framework and no runtime dependencies.
- Vite for local development and for building into `dist/`.
- Tailwind CSS 4 for layout and spacing; custom CSS in `newtab.css` for the glass, ribbon, buttons and colour tokens.
- `chrome_url_overrides.newtab` for the page.
- Permissions: `bookmarks` and `storage` only. Ask the owner before adding any other permission or any host permission.
- `chrome.storage.local` for the photo list, shown/opened history and folder choices; `chrome.storage.sync` for the card corner. Folder choices are not synced because bookmark IDs differ on each device.
- Chrome first. Keep browser API calls in one module so Firefox can be added later.

Suggested layout:

```
vite.config.js
extension/         Vite root
  newtab.html      page and one <template> per card state
  newtab.css       Tailwind, tokens and custom CSS
  newtab.js        page logic and card states
  options.html     settings page (also uses newtab.css)
  options.js       settings logic; every change is saved at once
  lib/browser.js   wrappers around chrome.* calls
  lib/browser.mock.js  stand-in bookmarks for `npm run dev`; not in the build
  lib/pick.js      bookmark selection (pure functions)
  lib/folders.js   which folders are included (pure functions)
  lib/photos.js    photo source, swappable: the Worker's list, or the bundled photos
  lib/photos.data.js   bundled photos, used without a Worker or when offline
  lib/photos.pick.js   photo choice and checks (pure functions)
  lib/settings.js  loads and saves settings; the Worker's address
  lib/theme.js     card colours from the photo colour
  public/          copied as is: manifest.json and photos/
test/              unit tests
e2e/run.js         drives the built extension in throwaway Chrome profiles
worker/
  wrangler.toml    schedule, searches and app name
  src/index.js     schedule, KV and /photos.json
  src/unsplash.js  Unsplash as a source, swappable
```

## Wallpapers

The extension never calls the Unsplash API directly and never contains the key.

1. A Cloudflare Worker runs on a schedule, fetches a batch of photo details and stores the list in Workers KV.
2. The extension downloads the list occasionally, caches it and picks one photo per new tab.
3. Images load directly from the Unsplash URLs in `photo.urls`. Do not proxy or rehost them.

The key is a Worker secret (`wrangler secret put`). Never commit it. The Worker lives on a subdomain of the owner's Cloudflare domain (to be provided).

Each tab chooses and preloads the photo for the next tab and leaves it in `localStorage`, because the colour must be known before the first paint.

Deploy only from `worker/`. In the main folder, `wrangler deploy` mistakes the extension for a website and rewrites its config. Steps: `npx wrangler login`, `npx wrangler deploy`, `npx wrangler secret put UNSPLASH_ACCESS_KEY`. Then put the address in `lib/settings.js` and rebuild.

Unsplash requirements:

- Credit the photographer and Unsplash, linking to the photographer's profile with UTM parameters.
- A new app gets 50 API requests an hour.
- The guidelines prohibit wallpaper apps and describe the API as for non-automated use. **The owner needs to clear this use, including the scheduled fetching, with Unsplash before public release.** Keep `lib/photos.js` swappable so another source can replace it.

## Build order

1. **Extension with a few bundled or hardcoded photos.** Card, selection, all actions and all states. No Worker and no Unsplash key. Stop here for the owner to try it for about a week.
2. **Worker**, replacing the hardcoded photos.
3. **Settings page**: card corner and included folders.

Do not start a later step until the owner asks.

## Working rules

- Test deletion only with a throwaway Chrome profile, never the owner's real bookmarks.
- Treat bookmark titles and URLs as untrusted: insert with `textContent`, never `innerHTML`.
- Keep selection and colour logic as pure functions with tests (`node --test`).
- `npm run dev`: the page with made-up bookmarks and hot reload. Add `?empty` to the address for the empty state.
- `npm run watch`: rebuilds `dist/` on every change. `npm run build` does it once.
- `npm test`: unit tests. `npm run test:e2e`: the real extension in temporary Chrome profiles.
- To run it: `npm run build`, open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and select `dist/`.

## Open questions for the owner

- Name of the extension
- Whether "read later" links live on the bookmarks bar (affects the default folders)
- Subdomain for the Worker
- Whether it will be published or stay personal
