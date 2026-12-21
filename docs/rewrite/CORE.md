# The core: what an area owner needs

Everything here is in `next/`. Build: `node next/build.mjs` (writes `dist-next/`, or `RX_OUT`). Types: `npx tsc -p next`.
Status: settings, features and page runtime are in. **Requests** and **worker** below are the agreed signatures; the code lands next.

## Your folder

`next/src/features/<area>/`. The build finds files by name; there is no list to edit.

| File | What it is |
| --- | --- |
| `settings.ts` | Your settings. The words are yours. Ids, types, defaults, choices, ranges, risk and safety are frozen (a test compares them with 0.8.0). |
| `<name>.feature.ts` | One feature: `feature` (when it runs) and `start` (what it does). Any subfolder. |
| `<name>.shared.ts` | Code or state used by several of your features. Loaded once per page. Any other file is **copied into each feature that imports it**, so state in it is not shared. |
| `<name>.early.ts` | Must run before the first paint. See "Early". |
| `worker.ts` | Your part of the background worker. |
| `pages/<name>.html` (+ `.ts`, `.css`) | An extension page. Becomes `options/<name>.html`. Load `<name>.js` and `<name>.css` in it. |
| `public/` | Copied as is into the extension, e.g. `public/rules/region.json`. |
| `build.mjs` | `export async function build({ out, target, esbuild, watch, base })` for what the build can't do, like the avatar editor. |

Names must be unique in your area. Importing another area's files: only its `*.shared.ts`.

## A feature

```ts
// next/src/features/games/updated.feature.ts
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { agoText, parseUpdated } from "./updated";

export const feature: Feature = {
  on: "games.updatedAgo",       // the setting. Off: this file is never loaded
  pages: ["game"],
  when: "idle",
};

export const start: Start = async (ctx) => {
  const stat = await ctx.find(".game-stat-updated");
  if (!stat) return;                                            // not there after 15 s, or stopped meanwhile
  const url = `https://games.roblox.com/v1/games?universeIds=${stat.dataset.universe}`;
  const time = await read(ctx, url, { parse: parseUpdated });   // unknown in, number out, throws on nonsense
  const out = h("p", { class: "text-lead" }, agoText(time));
  ctx.place(out, { at: ".game-stat-updated", where: "last" });
  ctx.every(30_000, () => { out.textContent = agoText(time); }); // sleeps in a hidden tab
};
```

That is all: no cleanup code. When the setting goes off or the page changes, everything made through `ctx` is undone.

Rules:
- **No work at the top of a file.** Only constants and functions. The build runs `feature` in Node.
- Use `ctx` for every listener, timer, observer and element. Anything else: `ctx.undo(() => ...)`.
- After `await`, `ctx.find` gives `null` and requests reject once the feature stopped. Just return; the core ignores that rejection.
- Nothing goes on `window`, and no `chrome-extension://` address goes into Roblox's page (it would give ROXTRA away).

### `on`
- `"id"`: the switch is on, or the choice or text is not `""`, `"off"` or `"default"`.
- `{ id, not: value }`, `{ all: [...] }`, `{ any: [...] }`, nested as you like, or `"always"`.
- A `parent` setting is not checked for you. If 0.8.0 checked it, write `{ all: ["avatar.tools", "avatar.rotator"] }`.

### `pages`
`"*"` (every www page) or names from `next/src/core/pages.ts`: home, game, item, bundle, catalog, profile, friends, inventory, communities, avatar, account, messages, charts, trades, transactions, pass, privateServer, search, banned, other, create (create.roblox.com). `ctx.page` is `{ name, id, path }`. `"*"` features keep running when Roblox changes page without a reload; the others stop and start again.

### `when`
Pick the latest one that works. Only the first four count against the page budget.
- `"now"` before Roblox draws (CSS). `"dom"` the HTML is there. `"idle"` quiet and visible: the normal choice.
- `{ appears: selector }` the element exists.
- `{ near: selector }` it is almost on screen. `{ hover: selector }` it is pointed at or focused. `ctx.hit` is that element.
- `{ message: name }` the worker sent this message.

### `slot`: no layout shift
`slot: { at: "#game-details", where: "after", height: 48 }` puts an empty 48 px box there **before** your code loads. Fill `ctx.slot`. Nothing in it when `start` ends: the box goes away. Use it whenever your UI pushes Roblox's content.

## `ctx`

| | |
| --- | --- |
| `get(id)` | A setting, typed, always current. |
| `watch([ids], run)` | A setting you read changed. Your `on` settings restart you by themselves. |
| `url(run)` | Same page, new query or hash (tabs). |
| `on(target, type, run, options?)` | Listener. |
| `after(ms, run)`, `every(ms, run)` | Timers. Each returns a way to stop it. |
| `find(selector, ms?)` | First match, now or later, else `null`. |
| `each(selector, run, { attrs? })` | Every match, now and later. Return a cleanup. `attrs: ["href"]` runs it again for recycled cards. |
| `near(el, run)` | Once, when it is almost on screen. |
| `frame(read, write)` | Measure in `read`, change in `write`. |
| `place(el, { at, where })` | Put it in the page; it comes back if Roblox redraws. Returns an animated remove. |
| `style(css)` | CSS for Roblox's own elements. Returns a function to change it. |
| `slot`, `hit`, `page`, `signal`, `name`, `undo(run)` | |

`find` and `each` look once per frame at what Roblox added, before it is painted. `each` sees elements when they are **added**, not when a class changes later.

## With the UI kit

`import { mount, button } from "../../ui"` loads one shared file, once. The core places a host in the page, the kit draws inside it:

```ts
const host = ctx.slot ?? h("div");
if (!ctx.slot) ctx.place(host, { at: "#content", where: "first" });
const root = mount(host, { signal: ctx.signal });
root.box.append(button({ label: "Sort", onPress }).el);
```

For the design lead: `next/src/ui/index.ts` is the kit's one entry. Set `motion.leave = (el) => ...` (from `"../core"`) and the core plays it on everything placed when a setting is switched off, up to 400 ms, with the element `inert`. `next/src/ui/theme.css`, if it exists, is on every page before the first paint. Import `h` from `"../core"`.

## Requests (`"../../core/net"`)

- `read(ctx, url, { parse, ttl?, body?, headers?, fresh?, private?, keep?, retry? })`: anything that changes nothing, also lookups by POST. Same request at the same time: sent once. Kept `ttl` ms (default 2 min). Waits and retries on 429 for the whole endpoint. Ends when your feature stops.
  - `private: true` for the viewer's own data: never kept past the page. `keep: true`: public data, also for the next page of this tab. Roblox's scripts can edit that copy: never use it for a price you act on. `fresh: true` asks again.
- `write(ctx, url, { as, method?, body? })`: anything that changes the account. `as` is the account you showed the user. It checks that account is still signed in, sends once, and never repeats a request that may have worked. It is not cancelled when the page changes.
- `batch({ max, wait?, load(ids) })` turns many single lookups into few requests. `thumb(ctx, kind, id, size?)` is built on it.
- `viewer()`: the signed-in user id, or `null`. Errors are `ApiError` with `status` and `retryAfter`.

## Worker (`worker.ts`) and messages

```ts
// messages.ts: imported by both sides
export const openPage = message<{ page: "options" | "playtime" }, void>("open-page", { from: "roblox", input: parsePage, limit: [5, 2_000] });
// worker.ts
export const worker: WorkerModule = {
  on: [answer(openPage, async ({ page }, sender) => { ... })],
  alarms: { "rx.pt": async () => { ... } },
  installed: async (reason) => { ... }, started: async () => { ... }, settings: async (get) => { ... },
};
// in a feature
await send(openPage, { page: "options" });
```

`from`: `"roblox"` (our script in the top frame of www.roblox.com), `"extension"` (our own pages) or `"any"` of the two. Everything else is refused before `input` runs. No area adds its own `chrome.*.addListener`: the shell has one of each.

## Early

`export const early: Early = { pages: ["communities"] }` and `export function run() {}`. It is loaded on its pages **even when the setting is off**, so keep it under 2 KB and only for what the first paint needs. `world: "MAIN"` runs in Roblox's own world: no core, no `chrome`, and Roblox can see and change everything it does.

## Budgets

The build fails when a page starts with more than half of 0.8.0's bytes, and prints every page. Counted: core, theme, early scripts, and all default-on features with `when` now, dom, idle or appears, with the shared files they need (the UI kit too). `node next/build.mjs` names the biggest files. Numbers: `next/budgets.json`.

## What web pages can see

Feature files are listed as web-accessible, because a feature that is off may not be loaded and the only other way to load later needs a new permission. In Chromium they sit behind an address that changes every session, so a page cannot look for ROXTRA by its extension id. A page that learns the address gets public source code that does nothing without the core. The core, settings and `chrome` are in a private world pages cannot reach. Pages can still notice our elements in the DOM.

## Tests

- Logic: `next/test/<area>/<name>.test.mjs` with `import { load } from "../kit.mjs"`; `const { agoText } = await load("features/games/updated.ts")`. Run `node --test next/test/<area>/*.test.mjs`.
- A feature in a real browser, everything mocked: `openBrowser()` from `../browser.mjs`; see `next/test/foundation/autoplay.browser.mjs`. Whatever you did not mock fails and is in `leaks`.
- Old e2e scripts: `node next/build.mjs && RX_OUT=dist-next node test/e2e-<name>.mjs`, on the owner's PC.
