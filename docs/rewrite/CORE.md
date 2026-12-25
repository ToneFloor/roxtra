# The core: what an area owner needs

Build: `node build.mjs` (writes `dist/`, or `RX_OUT`). Types: `npm run typecheck`.
Everything here is in and tested. Newest: the answers to your "Needs from core" at the end, `adopt`, frames, `--sizes`, limits for early scripts and worker parts.

## Your folder
`src/features/<area>/`. The build finds files by name; there is no list to edit.

| File | What it is |
| --- | --- |
| `settings.ts` | Your settings. The words are yours. Ids, types, defaults, choices, ranges, risk and safety are frozen (a test compares them with 0.8.0). |
| `<name>.feature.ts` | One feature: `feature` (when it runs) and `start` (what it does). Any subfolder. |
| `<name>.shared.ts` | Code or state used by several of your features. Loaded once per page. Any other file is **copied into each file that imports it**, so state in it is not shared. |
| `public.ts` | The only file other areas may import, on pages and in the worker. Also loaded once per page. Importing it must do nothing: write `/* @__PURE__ */` before a call at the top, like `message(...)`. |
| `<name>.early.ts` | Must run before the first paint. See "Early". |
| `worker.ts` | Your part of the background worker. |
| `budgets.json` | Your own limits in bytes: `{ "avatar/editor": 90000, "worker mcp/runtime": 20000, "avatar/stack": 4000 }` (a file above 64 KB, a worker part, an early script above 2 KB). |
| `pages/<name>.html` (+ `.ts`, `.css`) | An extension page. Becomes `options/<name>.html`. Load `<name>.js` and `<name>.css` in it. |
| `public/` | Copied as is into the extension, e.g. `public/rules/region.json`. |
| `build.mjs` | `export async function build({ out, target, esbuild, watch, base })` for what the build can't do, like the avatar editor. |

Names must be unique in your area.

**Load on demand:** `const { open } = await import("./editor")` makes `editor.ts` its own file, fetched at that moment. Works in features, shared files and the worker. Wrap it in `try`: a load can fail. A circle between two areas: use `await import("../avatar/public")` on one side.

## A feature
```ts
// src/features/games/updated.feature.ts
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
- Nothing runs in a hidden tab, without exception.
- Nothing goes on `window`, and no `chrome-extension://` address goes into Roblox's page (it would give ROXTRA away). Only exception: a frame in a closed root, see "Frames".

### `on`
- `"id"`: the switch is on, or the choice or text is not `""`, `"off"` or `"default"`. Also `{ id, not: value }`, `{ all: [...] }`, `{ any: [...] }`, nested as you like, or `"always"`.
- A `parent` setting is not checked for you. If 0.8.0 checked it, write `{ all: ["avatar.tools", "avatar.rotator"] }`.

### `pages`
`"*"` (every www page) or names from `src/core/pages.ts`: home, game, item, bundle, catalog, profile, friends, inventory, communities, avatar, account, messages, charts, trades, transactions, pass, privateServer, search, banned, other, create (create.roblox.com). `ctx.page` is `{ name, id, path }`. `"*"` features keep running when Roblox changes page without a reload; the others stop and start again.

### `when`
Pick the latest one that works. Only the first four count against the page budget.
- `"now"` before Roblox draws (CSS). `"dom"` the HTML is there. `"idle"` quiet and visible: the normal choice.
- `{ appears: selector }` the element exists.
- `{ near: selector }` it is almost on screen. `{ hover: selector }` it is pointed at or focused. `ctx.hit` is that element.
- `{ message: name }` the worker sent this message. Answer it with `ctx.receive`.

### `slot`: no layout shift
`slot: { at: "#game-details", where: "after", height: 48 }` puts an empty 48 px box (`height`: px, or a CSS length such as `clamp(...)`) there **before** your code loads. Fill `ctx.slot`. Nothing in it when `start` ends: the box goes away. Use it whenever your UI pushes Roblox's content.

## `ctx`
| | |
| --- | --- |
| `get(id)` | A setting, typed, always current. |
| `watch([ids], run)` | A setting you read changed. Your `on` settings start and stop you by themselves; with `any` of several, you keep running while one is still on, so watch each one you read. |
| `url(run)` | Same page, new query or hash (tabs). |
| `on(target, type, run, options?)` | Listener. |
| `after(ms, run)`, `every(ms, run)` | Timers. Each returns a way to stop it. |
| `again(go)` | Runs `go`; after a lost answer again in 15 s, in 60 s, and when the user comes back. A clear no from Roblox stays a no. |
| `back(ms, run)` | Each time the user comes back to the page, from another tab, window or game, at most once per `ms`. For what may have changed meanwhile: bought, played, added in another tab. |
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

For the design lead: `src/ui/index.ts` is the kit's one entry. Set `motion.leave = (el) => ...` (from `"../core"`) and the core plays it on everything placed when a setting is switched off, up to 400 ms, with the element `inert`. `src/ui/theme.css`, if it exists, is on every page before the first paint. Import `h` from `"../core"`.

## Requests (`"../../core/net"`)
- `read(ctx, url, { parse, maxAge?, body?, headers?, fresh?, private?, keep?, retry?, gap?, hidden? })`: anything that changes nothing, also lookups by POST. Equal requests at the same time are sent once. An answer up to `maxAge` ms old is fine (default 2 min; 0 still shares a running request). A 429 holds the whole endpoint and is retried; `retry: false` fails at once. `ctx` can be any `{ signal }`: pass the view's own signal, and closing the view cancels everything.
  - `private: true` for the viewer's own data: kept for that account and this page only. `keep: true`: public data, also for the next page of this tab. Roblox's scripts can edit that copy: never decide money on it. `fresh: true`: for a price or balance you act on.
  - Errors: `ApiError` with `status` (0: no answer) and `retryAfter` (seconds, or `null`: Roblox did not say). A stopped one rejects with `AbortError`.
- `write(ctx, url, { as, method?, body?, headers?, gap?, timeout?, parse? })`: anything that changes the account. `as` is the account you showed the user; Roblox is asked who is signed in before each send. Sent once, never repeated. It does not throw for a failure, it returns:
  - `{ state: "done", value }`
  - `{ state: "refused", why, status, retryAfter, body }`: nothing happened. `why`: `cancelled`, `account`, `unchecked`, `rate`, `challenge` (Roblox wants a security check), `answer` (Roblox said no).
  - `{ state: "unknown", status }`: it may have worked. Look first, never offer a plain "try again".
- `viewer()`: the account this page shows, or `null`. `whoIs(ctx)`: the same, but asks Roblox when the page does not say. `freshViewer(ctx)`: always asks.
- `batch({ max, wait?, load(life, ids) })`: single lookups, few requests. `wait`: ms the first id waits for others (20), or a function that says. `pages(ctx, url, { max, parse })`: follows a cursor; `complete` is true only when Roblox said so. `download(ctx, url, maxBytes)`: files from Roblox's file servers, without cookies; status 413: too large.

**Shared lookups** (`"../../core/lookups"`), one by one, sent in groups: `person` (names, by user id), `presence`, `thumb(ctx, kind, id, size?)`, `item(ctx, "Asset:12")`, `experience`, `votes`, `hasPlus(ctx)`, `group` (a community's name and date: Roblox answers one such question a second, so the worker asks for all tabs). `null` means Roblox did not say, never "gone" or "none". A failed request rejects. Only `thumb` keeps waiting: a picture still being drawn after 23 s, or lost too often, is asked for again when the user comes back. What must go on without it races it against `sleep(ctx, ms)`.

**Many account changes** (`"../../core/bulk"`): `bulk(ctx, list, (x) => write(...), { as, gap, onResult, onWait })`. One run per account over all tabs (`null`: another one is going), list fixed at the start, Stop (`ctx.signal`) checked before each send, only a 429 is tried again.

## Saved data (`"../../core/store"`)
- Change a list only like this. Two tabs can't erase each other's change:
  `await updateFor(uid, ["roxtra.tags"], (have) => ({ "roxtra.tags": add(have["roxtra.tags"]) }))`
  `have` is what is stored now. Return the keys to write (`null` removes one), or `null` to leave all. It may run twice, so it only computes. Rejects, with nothing written, when the read or write fails: tell the user.
- `readFor(uid, keys)`, `watchFor(uid, keys, run)`. Keys are the plain 0.8.0 names; `@<user id>` is added for you. `adopt(uid, "fr")`: 0.8.0's one-time move of a family of lists from before accounts existed. Call it before the first read, only with the signed-in account. The families are in `store.ts` and always move whole.
- For data without an account: `update(keys, change)`, `readKeys`, `watchKeys`.
- A page script can change `rx.*` and `roxtra.*` keys, but not the settings or `rx.accounts*`. Each change wakes the worker. For a cache that only one place writes, `chrome.storage.local.set` is fine.
- Settings: `saveSettings(patch, expected?)` and `resetSettings(ids?)` from `"../../core/settings/save"`. From roblox.com they can't touch custom CSS or what acts on the account. File import: `planImport` from `"../../core/settings/import"`.

**Other helpers:** `hides("robux")` from `"../../core"` (streamer mode; call it again in `ctx.watch`), `linkTarget(link)` from `"../../core/links"`, `date`, `dateTime`, `clock`, `ago`, `number`, `short`, `players` (how many play right now, rounded as on Roblox's tiles), `many`, `robux`, `byName` (for `sort`), `csv`, `download` from `"../../core/format"`. No `toLocaleString` or `localeCompare` of your own: the first one on a page costs 10 ms, and an unknown number would read "NaN" or 0 instead of "?".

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
- A worker file may import an area's `public.ts`. Page code in it that the worker does not use falls away; the build fails when some is left.
- A worker part has its **own copy** of what it imports, except `core/worker`. Hand state over as arguments.
- The worker sleeps after 30 s: nothing in a variable is safe.
- Accounts: set `login.mark` and `login.revision` in `top()`, call `forget()` after a swap. For one login at a time use `navigator.locks.request("rx.login", { mode: "shared" | "exclusive" }, ...)`.

## Early
`export const early: Early = { pages: ["communities"] }` and `export function run() {}`. It is loaded on its pages **even when the setting is off**, so keep it under 2 KB and only for what the first paint needs. `world: "MAIN"` runs in Roblox's own world: no core, no `chrome`, and Roblox can see and change everything it does. Settings are not read yet in an early script: `setting()` throws.

## Budgets
The build fails when a page starts with more than half of 0.8.0's bytes, and prints every page. Counted: core, theme, early scripts, and all default-on features with `when` now, dom, idle or appears, with the shared files they need (the UI kit too). `node build.mjs --sizes` lists every file. Numbers: `build/budgets.json`. The tight pages are messages, search, private server and other: the limit is 21.3 KB, about 1 KB is left for all areas together. The UI kit alone (15 KB) does not fit there at page start, so load it on `near`, `hover`, a message or a click.

**Packs** (`build/packs.mjs`): the build puts what a page starts with into two scripts that the manifest places right after the core: `pack-all` (every page) and `pack-<page>`. Features with `near` are in `pack-<page>-near`, fetched whole when the first of them is due. There is no list to edit: a new feature that is on by default is in its page's pack by its `when`. Everything else stays a file of its own, and so does every file in a pack, for a pack that will not load.

**Where files that load later are**: in `f` and the version (`__RX_F__`, "f1.0.1"). After an update the running copy still finds its own parts there (`scripts/update.py` keeps that folder until the next update), instead of getting new ones that don't fit it.

**Two feature lists**: a page's list (`page-<page>`) holds the features that can run with default settings, and the ids of the settings the others wait for. Those others are in `later-<page>`, fetched only when one of these settings is not at its default: at page start, or the moment it changes in an open tab. The build decides it from `on` (all, any, not), so there is no list to edit. The second list comes in `pack-later-<page>` with the code of its `when: "now"` features, so a theme is there as early as before. If it will not load, the core reports it and tries again at the next settings change.

**What the core costs at page start** (profile, December 2026: 10 to 13 ms on item, game and Home): the page watcher and its searches take about 4.5 ms on item and game and under 1 ms on Home; settings, lists and packs 1 to 2 ms; the rest is 20 to 30 small starts of 0.1 to 0.6 ms each. Tried: one full look instead of reading every record when Roblox adds more than 60 pieces at once. Eight visits showed no clear gain, so it is not in. What would help: asking a waiting selector only about what was added instead of the whole page (then every wait on a class that Roblox sets later must say so, or it is missed), and fewer features that start by themselves.

**What appears by itself** (nobody pressed anything in the last seconds) fades in with CSS alone: `swap` and `collapse` measure nothing then. After a press they move everything as described in DESIGN.md.

## Frames, and what web pages can see
- Only `options/switcher.html` and `avatar/page/index.html` can be shown inside roblox.com: `chrome.runtime.getURL(...)` in an `<iframe>` in a closed root. In there `chrome` works and there is no `ctx` and no Roblox login. Talk to the worker with `from: "frame"` messages. `"extension"` messages refuse a frame.
- Never `parent.postMessage` from a frame: it tells Roblox's page our extension id. Any page that learns the address can show the frame too, so the worker answers a frame only with the secret our own window gave it. No blur, fade or filter on a frame that can ask for one (plan decision 44).
- Feature files are web-accessible, because loading them later in any other way needs a new permission. In Chromium their address changes every session, so a page can't look for ROXTRA by its id. A page that learns one gets public source code that does nothing without the core. The core, settings and `chrome` live in a private world. Pages can still notice our elements.

## Tests
- Logic: `test/<area>/<name>.test.mjs` with `import { load } from "../kit.mjs"`; `const { agoText } = await load("features/games/updated.ts")`. Run `node --test test/<area>/*.test.mjs`.
- Requests: `fakeRoblox((q) => ({ json }))` answers every fetch and lists what was sent; `"lost"` breaks the connection. Storage: `fakeChrome({ local })`. Worker: `startWorker('export { worker } from "./features/<area>/worker"')` gives `send(name, data, sender?)`. Examples: `test/core/`.
- A feature in a real browser, everything mocked: `openBrowser()` from `../browser.mjs`; see `test/foundation/autoplay.browser.mjs`. Whatever you did not mock fails and is in `leaks`.
- Every setting on at once, on 17 pages: `test/all-on.browser.mjs` (GitHub, about 3 minutes). A new page or a new thing on a crowded spot: add it to `test/all-on/pages.mjs`. What is meant to overlap goes into that page's `known`, with the reason.
- Closed roots: `node build.mjs --test` writes `dist-test/`, where they are open, so Playwright's `page.locator()` sees inside; in `evaluate` use `deep`: `import { deep } from "../browser.mjs"`. Never ship it: a release build that contains test code fails.
- Old e2e scripts, on the owner's PC: `node build.mjs --test && RX_OUT=dist-test node test/e2e-<name>.mjs`.

## Answers to "Needs from core"
Not named here: it is in the core as you asked, see above. **No** means: use what stands behind it. For everybody:
- `session.ts` and `userScope.ts` from the plan are `viewer`/`whoIs`/`freshViewer` in `core/net` and `updateFor`/`readFor`/`watchFor`/`adopt` in `core/store`. Move your own locks and `storage.onChanged` listeners onto them: two different locks around one key protect nothing.
- A locked update covers several keys at once, objects as well as lists, and all tabs, extension pages and the worker. From roblox.com it goes through the worker, because Roblox's scripts can hold a web lock of their own site.
- Stop on leaving a view: pass the view's own `{ signal }`. It also ends waits, retries and a `bulk` run. A write already sent is not taken back.
- Real-click check, reduced motion, dialogs: the UI kit (`real`, `seen`). Paying: `payments(ctx)` from `catalog-buying/public`.
- **No** registry of named openers or page slots: export a function from your `public.ts`, the other area calls `await import("../avatar/public")`. **No** storage helper with a validator: check what you read in your own small parse function, and let it throw on nonsense.

**By area**
- **accounts:** `top()` runs first at every worker start. `from: (sender) => ...` gets the untouched sender before anything else runs. `login.mark` returning `null` stops `account()` during a swap; `forget()` is your `forgetUserId`. The core never caches, logs or exports `rx.accounts*` and never opens session storage to pages. Key names: `chrome.storage.local.getKeys()`, with your own fallback for older browsers. Idle on every page: `pages: "*"`, `when: "idle"`. Gear items: your own `public.ts`. Updater: `busy()`.
- **avatar:** the framed page sends everything through worker messages with `from: "frame"`. A 429 on `avatar/render` holds it for all your features in that tab; use `retry: false` there. `update(["localOutfits"], ...)` works from your own page and the worker, not from roblox.com. Owned checks: your own `batch`. Keep the one-time code: a page that learns the frame's address can frame it too. Limit for the early script: `"avatar/stack"` in `budgets.json`.
- **catalog-buying:** all messages end in the one worker, so a queue there guards `mcp.jobs`; use `update` for the record itself. `refused` means nothing happened, also for "account changed" and a security check. No connection is `unknown`: the browser can't prove that nothing left. `import("./x.shared")` loads when called and does not count at page start. **No** `public.worker.shared.ts`: `public.ts` serves the worker too, as your `paymentRecord()` does; delete the bridges once nobody imports them.
- **communities:** a new `?id=` comes through `ctx.url`, it does not restart the feature. "Signed in only": `if (!await whoIs(ctx)) return` in `start`. Icons: `thumb(ctx, "groups/icons", id)`. Navigation listener: add it in `top()` with a URL filter and check the setting inside. One added later is lost when the worker sleeps.
- **discover-chat:** first focus or press: `when: { hover: selector }`. Parent rule: `{ all: ["notify.items", "notify.newReleases"] }`. Limits per sender: `limit` in the message. Last account: `known()`. One `updateFor` over both keys for the bookmark move.
- **games:** "nothing older than 60 s": `maxAge: 60_000`, which shares a running request. `near` starts at 300 px, **no** other margin. **No** click trigger: a small feature with a listener that calls `import()`. Space for the strip: `slot`, or CSS with `when: "now"` and `ctx.style`. The playtime chip: your `PLAYTIME_SPOT`.
- **home-friends:** `presence`, `person`, `bulk` as asked. After an import in the worker: `changed: { keys, run }`. To follow the text of one small element, your own `MutationObserver` with `ctx.undo` is fine.
- **items:** `download` now takes `contentdelivery.roblox.com` too. Status 413: too large. 0: no answer. So `files/fetch.shared.ts` can drop its copy. create.roblox.com: `pages: ["create"]`. **No** "on screen" helper: your own `IntersectionObserver` with `ctx.undo`, as `near` fires once.
- **look:** **no** single start read for settings and layout: `readKeys([...])` in one call. The mirror: an early script. `rx-panel-write` is gone: `update()`. Hotkeys: `ctx.on(document, "keydown", ...)`. Hidden parts: `hides(part)` in `ctx.watch`.
- **mcp:** `loadWorkerPart(name)` is `await import("./name")`; a failed load rejects. "Not after this time": `AbortSignal.timeout(ms)` in the life you pass. Login changed: abort in `onForget`. Status and headers: `raw`. Files: `write` with `FormData` and `timeout`. Size per part: `"worker mcp/runtime"` in `budgets.json`. `scripts/` and the tools: your `build.mjs`. Jobs and payments: `catalog-buying/public`.
- **profile:** the families live in `adopt(uid, "fr")`, so `userStore.ts` needs no list and no lock of its own. Copy ID: `copy` from `foundation/public` with `ctx.receive`. Record of open payments: yes, and it is `catalog-buying`'s.
- **servers:** pictures by player token: your own `batch`. Values that survive a sleeping worker: `chrome.storage.session`. Page: `pages/playtime.html`. Sizes: `--sizes`.
- **settings-ui:** `saveSettings`, `resetSettings(ids?)` and `planImport` are in the core. The import no longer stores a value that is set already. JSON for the panel: write it to the folder `f` that your `build.mjs` is given. `openPage`: `foundation/public`. `enabledParts`, `togglePreset`: `look/public`. `mcpCall`: `mcp/public`.
- **trades-money:** `retryAfter` is `null` when Roblox did not say. `item` is the shared details call. "A purchase happened": an export of `catalog-buying/public`, not there yet; ask that owner. Rules, log and judged ids in one object: one `updateFor`.
