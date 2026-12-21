# The core: what an area owner needs

Everything here is in `next/`. Build: `node next/build.mjs` (writes `dist-next/`, or `RX_OUT`). Types: `npx tsc -p next`.
Everything below is in and tested. New since the first version: requests, saved data, worker, `import()`, `public.ts`, test build. `ttl` is now `maxAge`.

## Your folder

`next/src/features/<area>/`. The build finds files by name; there is no list to edit.

| File | What it is |
| --- | --- |
| `settings.ts` | Your settings. The words are yours. Ids, types, defaults, choices, ranges, risk and safety are frozen (a test compares them with 0.8.0). |
| `<name>.feature.ts` | One feature: `feature` (when it runs) and `start` (what it does). Any subfolder. |
| `<name>.shared.ts` | Code or state used by several of your features. Loaded once per page. Any other file is **copied into each file that imports it**, so state in it is not shared. |
| `public.ts` | The only file other areas may import. Also loaded once per page. Importing it must do nothing. |
| `<name>.early.ts` | Must run before the first paint. See "Early". |
| `worker.ts` | Your part of the background worker. |
| `budgets.json` | `{ "avatar/editor": 90000 }`: your own limit for a file above 64 KB. |
| `pages/<name>.html` (+ `.ts`, `.css`) | An extension page. Becomes `options/<name>.html`. Load `<name>.js` and `<name>.css` in it. |
| `public/` | Copied as is into the extension, e.g. `public/rules/region.json`. |
| `build.mjs` | `export async function build({ out, target, esbuild, watch, base })` for what the build can't do, like the avatar editor. |

Names must be unique in your area.

**Load on demand:** `const { open } = await import("./editor")` makes `editor.ts` its own file, fetched at that moment. Works in features, shared files and the worker. Wrap it in `try`: a load can fail. A circle between two areas: use `await import("../avatar/public")` on one side.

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
- To run in a hidden tab (only the armed queue may): plain `setTimeout` with `ctx.undo`, and `hidden: true` on requests.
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
- `{ message: name }` the worker sent this message. Answer it with `ctx.receive`.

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
| `receive(message, run)` | Answer a message from the worker. |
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

- `read(ctx, url, { parse, maxAge?, body?, headers?, fresh?, private?, keep?, retry?, gap?, hidden? })`: anything that changes nothing, also lookups by POST. Equal requests at the same time are sent once. An answer up to `maxAge` ms old is fine (default 2 min; 0 still shares a running request). A 429 holds the whole endpoint and is retried; `retry: false` fails at once. `ctx` can be any `{ signal }`: pass the view's own signal, and closing the view cancels everything.
  - `private: true` for the viewer's own data: kept for that account and this page only. `keep: true`: public data, also for the next page of this tab. Roblox's scripts can edit that copy: never decide money on it. `fresh: true`: for a price or balance you act on.
  - Errors: `ApiError` with `status` (0: no answer) and `retryAfter` (seconds, or `null`: Roblox did not say). A stopped one rejects with `AbortError`.
- `write(ctx, url, { as, method?, body?, headers?, gap?, timeout?, parse? })`: anything that changes the account. `as` is the account you showed the user; Roblox is asked who is signed in before each send. Sent once, never repeated. It does not throw for a failure, it returns:
  - `{ state: "done", value }`
  - `{ state: "refused", why, status, retryAfter, body }`: nothing happened. `why`: `cancelled`, `account`, `unchecked`, `rate`, `challenge` (Roblox wants a security check), `answer` (Roblox said no).
  - `{ state: "unknown", status }`: it may have worked. Look first, never offer a plain "try again".
- `viewer()`: the account this page shows, or `null`. `whoIs(ctx)`: the same, but asks Roblox when the page does not say. `freshViewer(ctx)`: always asks.
- `batch({ max, load(life, ids) })`: single lookups, few requests. `pages(ctx, url, { max, parse })`: follows a cursor; `complete` is true only when Roblox said so. `download(ctx, url, maxBytes)`: files from rbxcdn, without cookies.

**Shared lookups** (`"../../core/lookups"`), one by one, sent in groups: `person` (names, by user id), `presence`, `thumb(ctx, kind, id, size?)`, `item(ctx, "Asset:12")`, `experience`, `votes`, `hasPlus(ctx)`. `null` means Roblox did not say, never "gone" or "none". A failed request rejects.

**Many account changes** (`"../../core/bulk"`): `bulk(ctx, list, (x) => write(...), { gap, onResult, onWait })`. One run per tab, list fixed at the start, Stop (`ctx.signal`) checked before each send, only a 429 is tried again.

## Saved data (`"../../core/store"`)

- Change a list only like this. Two tabs can't erase each other's change:
  `await updateFor(uid, ["roxtra.tags"], (have) => ({ "roxtra.tags": add(have["roxtra.tags"]) }))`
  `have` is what is stored now. Return the keys to write (`null` removes one), or `null` to leave all. It may run twice, so it only computes. Rejects, with nothing written, when the read or write fails: tell the user.
- `readFor(uid, keys)`, `watchFor(uid, keys, run)`. Keys are the plain 0.8.0 names; `@<user id>` is added for you. `adopt(uid, group, keys)`: 0.8.0's one-time move of lists from before accounts existed, same marks.
- For data without an account: `update(keys, change)`, `readKeys`, `watchKeys`.
- A page script can change `rx.*` and `roxtra.*` keys, but not the settings or `rx.accounts*`. Each change wakes the worker. For a cache that only one place writes, `chrome.storage.local.set` is fine.
- Settings: `saveSettings(patch, expected?)` and `resetSettings()` from `"../../core/settings/save"`. From roblox.com they can't touch custom CSS or what acts on the account. File import: `planImport` from `"../../core/settings/import"`.

**Other helpers:** `hides("robux")` from `"../../core"` (streamer mode; call it again in `ctx.watch`), `linkTarget(link)` from `"../../core/links"`, `date`, `dateTime`, `number`, `short`, `robux`, `csv`, `download` from `"../../core/format"`.

## Worker and messages

```ts
// messages.ts: imported by both sides
import { message } from "../../core/messages";
export const openLog = message<{ id: number }, string>("rx-open-log", { from: "roblox", input: parseId, limit: [5, 2_000] });
// worker.ts
import { answer, type WorkerModule } from "../../core/worker";
export const worker: WorkerModule = {
  on: [answer(openLog, async ({ id }) => (await import("./log")).open(id))], // log.ts is loaded only now
  alarms: { "rx.pt": async () => { ... } },                                  // made with setAlarm(name, minutes | null)
  settings: (s) => setAlarm("rx.pt", s.get("playtime.track") ? 5 : null),       // after start and after every settings save
};
// in a feature
import { send } from "../../core/messages";
await send(openLog, { id: 5 });   // rejects with a text you can show
```

- `from`: `"roblox"` (our script, top frame of www.roblox.com), `"extension"` (our page in a tab or the popup), `"any"` of the two, `"frame"` (our page inside another page), `"worker"` (to a page: `toPage(tabId, message, data)` there, `ctx.receive` here), or your own `(sender) => boolean`. Anyone else is refused before `input` runs. `input` returns the checked data, or `null` to refuse.
- More fields: `top()` (every worker start, first, no `await`; also the place for a browser event the shell lacks), `started(reason)`, `changed: { keys, run }`, `ports`, `menus`, `busy()` (the updater waits).
- `"../../core/worker"` also has `read`, `write`, `raw`, `account(life)`, `known()`, `updateFor`, `readSettings`, `hides(part, s.get)`. `lookups`, `store`, `bulk` and `net` work in the worker too. There is no page: `setting()` throws and `viewer()` is `null`; use `readSettings()` and `account()`.
- A worker part has its **own copy** of what it imports, except `core/worker`. Hand state over as arguments.
- The worker sleeps after 30 s: nothing in a variable is safe.
- Accounts: set `login.mark` and `login.revision` in `top()`, call `forget()` after a swap. For one login at a time use `navigator.locks.request("rx.login", { mode: "shared" | "exclusive" }, ...)`.

## Early

`export const early: Early = { pages: ["communities"] }` and `export function run() {}`. It is loaded on its pages **even when the setting is off**, so keep it under 2 KB and only for what the first paint needs. `world: "MAIN"` runs in Roblox's own world: no core, no `chrome`, and Roblox can see and change everything it does. Settings are not read yet in an early script: `setting()` throws.

## Budgets

The build fails when a page starts with more than half of 0.8.0's bytes, and prints every page. Counted: core, theme, early scripts, and all default-on features with `when` now, dom, idle or appears, with the shared files they need (the UI kit too). `node next/build.mjs` names the biggest files. Numbers: `next/budgets.json`. The tight pages are messages, search, private server and other: the limit is 21 KB and the core with theme takes 19. The UI kit alone (15 KB) does not fit there at page start, so load it on `near`, `hover`, a message or a click.

## What web pages can see

Feature files are listed as web-accessible, because a feature that is off may not be loaded and the only other way to load later needs a new permission. In Chromium they sit behind an address that changes every session, so a page cannot look for ROXTRA by its extension id. A page that learns the address gets public source code that does nothing without the core. The core, settings and `chrome` are in a private world pages cannot reach. Pages can still notice our elements in the DOM.

## Tests

- Logic: `next/test/<area>/<name>.test.mjs` with `import { load } from "../kit.mjs"`; `const { agoText } = await load("features/games/updated.ts")`. Run `node --test next/test/<area>/*.test.mjs`.
- Requests: `fakeRoblox((q) => ({ json }))` answers every fetch and lists what was sent; `"lost"` breaks the connection. Storage: `fakeChrome({ local })`. Worker: `startWorker('export { worker } from "./features/<area>/worker"')` gives `send(name, data, sender?)`. Examples: `next/test/core/`.
- A feature in a real browser, everything mocked: `openBrowser()` from `../browser.mjs`; see `next/test/foundation/autoplay.browser.mjs`. Whatever you did not mock fails and is in `leaks`.
- Closed roots: `node next/build.mjs --test` writes `dist-next-test/`, where they are open, so Playwright's `page.locator()` sees inside; in `evaluate` use `deep`: `import { deep } from "../browser.mjs"`. Never ship it: a release build that contains test code fails.
- Old e2e scripts, on the owner's PC: `node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-<name>.mjs`.
