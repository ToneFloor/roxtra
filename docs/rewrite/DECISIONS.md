# ROXTRA: the rules the code was written to

Comments and notes call this "the plan" or PLAN. How the work was split over people is left out; git history has it.

## What must not change (breaking one of these loses a user's data or access)

1. **Setting ids and defaults**, the settings export format, and every key and value shape in `chrome.storage` and IndexedDB. An update from 0.8.0 keeps everything.
2. **The account vault format.** Accounts saved by 0.8.0 must unlock in the new version with the same passphrase.
3. **MCP:** tool names, arguments, results, the native messaging protocol, and the files installed on the user's computer.
4. **Manifest permissions:** none added. The auto-updater refuses a release that asks for new ones.
5. **Release shape:** `dist/chrome` layout, version in `manifest.json`, the Firefox build, `scripts/update.py`.
6. **Every feature in `FEATURES.md`**.
7. **Theme packs** (`docs/theme-pack.schema.json`).

## Safety (this extension handles Roblox logins and can spend Robux)

- Anything that acts on the account waits for a confirm click and is off by default. Exact-price checks before every purchase. A payment with an unknown outcome is never repeated.
- Page scripts are hostile: never trust a page event, DOM node or message for an account action. Keep the guards against synthetic clicks and invisible elements.
- An animation must never weaken those guards or be blocked by them: a control that is fading in is not yet clickable, and is clickable as soon as it is visible.
- Never print, log or commit cookies, tokens or API keys. This repo is public: no personal data, account names or local paths in code, docs or commits.
- Private UI is masked in streamer mode.
- No live Roblox calls from Cloud, no real account, no spending. Tests use the mocks in `test/`.

## Speed (measured against 0.8.0, enforced by the build)

- Content script start on a page: at most half of 0.8.0's bytes and main-thread time. Shared code is loaded once, not bundled into every page script.
- A feature that is switched off costs zero: its code is never loaded.
- One shared page observer, one request layer (dedupe, batching, cache, rate-limit backoff), one settings store. No feature creates its own.
- No polling when an event exists. Nothing runs in a hidden tab. Every listener, timer and observer is cleaned up when a feature is turned off or the page changes.
- Read layout first, then write. No layout shift when our UI arrives: reserve the space.
- Long lists render only what is visible.

## Motion

- Everything that appears, leaves, moves or changes state is animated: open and close, tabs, toggles, press and hover, list add, remove and reorder, number changes, loading to loaded, drag, toasts.
- One motion system in `src/ui/motion`, one set of durations and easings. No hand-written transitions in features.
- Transform and opacity only. 120-320 ms. Interruptible: a second click reverses from where it is. The user never waits for an animation.
- No endless loops, nothing animates off screen, and 60 fps on a page with 100 cards.
- `prefers-reduced-motion` and the existing motion setting are respected everywhere.

## Look

- Native to Roblox: dark and light, its fonts and spacing, and user themes.
- One main thing per screen, one accent colour, one filled button per view. Separated, uncluttered layouts. Niche info behind tabs or a small "?".
- No gradients, glows, glass, icon tiles or coloured left borders. The quality comes from spacing, type and motion.
- Keyboard and screen reader support for every control.

## Code

- TypeScript strict, no `any` at boundaries. Small files with one job. No new dependencies.
- Validate everything from Roblox, the page, storage and MCP where it enters.
- The least code that does the whole job. Comments say why, in one line.

## Tests

- The old e2e scripts in `test/` are the yardstick: they run against the new build through `RX_OUT`. A selector may change when the UI changes. An assertion may never be weakened or deleted to get a pass; list each changed one in your area file with the reason.
- Unit tests for logic that can break silently: money, vault, parsers, permission checks, migrations. Each must fail when the code is broken.

## Decisions (newest rules win over the text above and over your spec)

1. **Sharing between areas.** An area may import from another only through that area's one public file, `src/features/<area>/public.ts`. Keep it small and typed, with no code that runs on import and no import cycles. Heavy parts behind it load on demand. The build fails on any other cross-area import.
2. **Core owns** the signed-in viewer (`session.ts`) and per-account storage (`userScope.ts`), including a locked "read, change, write one list" helper. Two open tabs must never erase each other's data.
3. **settings-ui owns** the ROXTRA header and tab on Roblox's settings page (`accountHeader.ts`, `accountsettings.ts`, `accountTab.ts`) and `optionsearch.ts`. `accounts` keeps the gear menu.
4. **MCP login-recovery "status" becomes read-only.** The answer keeps its shape. Automatic recovery still runs at every worker start.
5. **Always-on worker safety code** (login crash recovery) is exempt from "off costs zero" and from the size target. Keep its states as they are and port its tests first.
6. **Bugs found in the old code get fixed in the new one**, each with a test when it touches money, logins, saved data or privacy. Behaviour a user would notice otherwise stays the same: note it, don't change it.
7. **Presets keep their current contents**, "Recommended" included.
8. **Anything from outside with a size** (files, lists, strings) gets a limit on time as well as bytes, and heavy parsing stays off the page's main thread.
9. Closing or leaving a view cancels its pending requests, retries and countdowns.
10. **One payment gate for everything that spends Robux** (quick buy, copy outfit, limiteds, MCP). `catalog-buying` owns it and lands it first in phase 2; the others use its `public.ts`. The gate saves "payment started" per account before it sends, so a payment with an unknown outcome blocks a repeat even after a reload or from a second tab. Failing to read the price, the balance or the ownership means stop, never "go ahead". Closing the panel stops the run before the next purchase. MCP keeps its tool answers. New storage keys are fine; old ones keep their shape.
11. **Account actions take their target from the URL or Roblox's API, never from page elements.** The name shown in the confirm comes from the API for that same id. The request is tied to the account that saw the dialog. A timeout is reported as "may have worked", not as a failure.
12. `discover-chat` owns moving old bookmarks over (`normalizeBookmarks`). `profile` keeps the bot check and the user data store, and shares them through its `public.ts`.
13. Copy outfit stays on by default.
14. Every Robux amount and private count we draw is masked in streamer mode.
15. **Unknown is never shown as zero, safe or fine.** A value we can't read, or a source that stopped updating, says so. The trade risk score never gives its calmest level on stale sales data, and trade rules don't judge a trade while its values are missing.
16. **A failed read never leads to a write.** If saved data can't be read, keep it and stop. Never replace it with an empty default.
17. `home-friends` owns `homePlus.ts` (it is Home page code).
18. **Moved files:** `userPicker.ts` to `settings-ui` (shared through its `public.ts`), `copyUniverse.ts` to `profile`, `moderationLink.ts` to `accounts`, `createStore.ts` to `items`.
19. **Tests see inside our UI** through a test build flag that opens closed roots, plus one deep-query helper. The release build contains neither, and the build checks that.
20. **Bulk actions on the account:** one run at a time, the list is fixed when the run starts, and Stop is checked before every single request. Changing a filter never changes a running job.
21. A full list (such as 50 saved community layouts) refuses with a clear message. It never drops an old entry silently.
22. "Leave communities" stays where it is today. If Roblox no longer shows members that page, report it as a bug.
23. **Nothing is copied.** An idea may come from another extension. Code, texts, numbers, lists and pictures never do, also not from ROXTRA's own files up to version 1.0.1 (`CLEANROOM.md`). Replaced on 24 December 2026; before, parts that followed RoGold kept a source line.
24. **The payment gate (10) also covers private server purchases and renewals.** Every write to Roblox ends as done, refused or unknown. A lost connection is unknown.
25. **Queue to join is gone** (owner, 2026-12-22). With it went the one exception for hidden tabs.
26. Server region stays, with today's default. Server cards may use our own markup; list the one changed test check in your area file.
27. **MCP arguments may only grow by optional ones.** Role creation may gain `expectedPrice`. No new `force`: after an unknown outcome, the tool reads Roblox (the role list, the outgoing trades) to settle it, and unblocks itself when nothing was sent. "All pages" may return `nextCursor` past its limit.
28. **Raw MCP requests that spend** (`roxtra_roblox_fetch` to a known purchase address) still work, and go through the payment gate's record, so a repeat after an unknown outcome is blocked.
29. **MCP endpoint facts** (method, path, body, limits, quirks) may be converted into the new table format by a script. All logic is written new. Port the old unit tests with their assertions unchanged first. `mcp` owns `test/mcp-bench.mjs`. The helper stays `.mjs`.
30. **Worker code loads on demand** through core (`loadWorkerPart`), so MCP costs nothing while it is off. A part that fails to load gives a clear error. It must be proven on the owner's PC after a browser restart and after the updater's reload before anything ships on it.
31. **Streamer mode has one list of private parts.** Core answers `privacy.hides(part)`, the kit draws `Private(el, part)`, and each area lists its private parts in its area file. This covers buy dialogs, earnings, the player card, private messages and desktop notifications.
32. **Theme pack CSS can never cover, restyle or hide a confirm.** Text on an accent keeps a contrast of at least 4.5:1.
33. `look` owns the page CSS from `global.ts` and the engine that applies saved layouts, Home included; each area declares its movable parts. A layout item that isn't on the page right now is remembered, never dropped. `items` owns `e2e-item-layout`, `games` owns `e2e-play-layout`.
34. "Mark all chats as read" stays a single click and on by default, as today. `discover-chat` owns `bookmarkMove.ts`. An import that has to leave something out says exactly what.
35. **Home sections:** `home-friends` keeps the code that finds Home's sections and applies the order before the page shows. `look` owns the saved layout format, the editor and the shared "apply an order" function it calls. Only `look` writes the saved layout.
36. **Names come from core's one names and status service**, by user id. Roblox's friends answers can hold empty names, so test mocks must include that case. A person missing from a partial or failed answer is not "no longer a friend", and neither is someone the user removed.
37. **The 3D viewer** (`view3d.ts`, `view3dLoader.ts`) belongs to `avatar`; `items` and `catalog-buying` use it through `avatar`'s public file. `items` keeps its 3D screen and `e2e-view3d`.
38. `avatar.aved` stays, off by default. The full editor gets the Tools menu, so features that can't be reached today can be.
39. **Public item prices stay visible in streamer mode.** Decision 14 is about the viewer's own amounts: balance, spent, earned, inventory value, community funds.
40. **An answer we can't read is an error, never an empty avatar, outfit or list.** No write is ever planned from it. The full editor's Save checks the signed-in account and re-reads what is worn first.
41. `FEATURES.md` is updated at cut-over. Put missing or wrong lines for your area in your area file's Status.
42. **Small pages** (messages, search, private server, other) have about 2 KB of room. Features there load the UI kit when the user first needs it, never at page start.
43. The area's shared file is `public.ts`. A `public.shared.ts` that only passes it on is removed once nobody imports it.
44. No blur, fade or filter on a frame that can ask for a confirm: the kit refuses presses it can't see clearly. Mask inside the frame instead.
45. **Buying, sending, deleting, unfriending and leaving always go through the kit's `confirm`**, never a plain button. Its press button is asleep for the first half second: tests wait until it is enabled.
46. When the worn avatar can't be read, the avatar editor gives way to Roblox's own, with one line saying why, as 0.8.0 did. A read that fails later keeps the draft and never closes the editor.
47. `on: { any: [...] }` does not restart a feature when one of its settings flips while another stays on: `watch` every one you read (CORE.md).
48. **45 more features (PR #34) are part of the rewrite.** The PR's settings (`test/core/new-settings.json`) are fixed: same ids, types, defaults, risks. Its code is only the reference for what a feature does. Page limits grew by half of what the same features cost in the old build, and `core.js` by 1 KB for the 88 new settings; the "half of 0.8.0" rule stands.
49. **New features that act on the account** (send Robux, bulk badge removal, private server switches, status edit, favourite, presence, beta programs, privacy, theme switch, quick outfits) go through the kit's `confirm`, core's `write`, and the per-account run records; sending Robux also goes through the payment gate (10, 24, 45). Deleting badges can't be undone: the confirm lists them.
50. **Our view of the Messages page is gone** (owner, 2026-12-22): only Roblox's own page stands there. Pop-ups for new messages stay, off by default.
51. **A game page says nothing twice** (owner, 2026-12-22): the strip under the title keeps Details and the playtime only, our Events tab and Notify me are gone, past events are a button beside Roblox's own Events.
52. **One place writes numbers, Robux, counts, clock times and the order of names:** `src/core/format.ts` (`number robux short players many clock date ago byName`). What we don't know reads "?", never 0 and never "Free".
53. **A lost answer asks again by itself** (`ctx.again`: after 15 s, after 60 s, and when the user comes back). A clear no from Roblox does not. Where the user waits for the answer there is also "Try again". What writes, buys or sends is never sent a second time by itself.
54. **"Nothing there" is only said after an answer that says so.** Until then the part waits, or says that it could not be read.
55. **One word for one thing, and the page's word first:** games (not experiences), Marketplace (not catalog), "Save as outfit", "View servers", "Min players". Errors read "Couldn't … Try again.", a wait reads "Roblox is limiting requests. Going on in 9 s…". A window is called what its button says. No "…" at the end of a button.
56. **What can't be had again with one press asks first,** also when it only sits on this device: viewing history, recent searches.
57. **A window, question or menu belongs to the page it was opened on.** It closes when the user goes to another page or tab (`elsewhere` in `src/core/pages.ts`), not when Roblox tidies its own address or when only its button goes away. Panels at the side stay. A question that closes this way is a no, except where nobody meant to say no: "Appear offline?" and the question before a new private server come once more. A run stops before its next request, and a message says what was done.
58. **Recording hides every Robux amount**, not only the balance: what a creator earns is more private than what is in the top bar. "amounts" is part of that preset; Custom still tells the two apart.
59. **A page of ours that asks for money by remote control names the price first.** Turning a paid private server on can cost Robux, so `update` with `active: true` needs `expectedPrice` and goes through the payment record, like the renewal does: a guest's daily limit counts it. A price we can't read is null there, never 0.
60. **One settings page** (owner, 2026-12-24): the ROXTRA side of Roblox's settings has every setting, like our own page. "All settings", "Quick settings" and tabs are gone. Sections, then groups with one plain sentence, then one line per setting; its options are folded under it, and what it does stands beside the list.
61. **Settings saved from Roblox's page:** the worker takes every real setting from there, account actions and custom CSS too. On that page those two kinds need a press in plain sight (95 % visible), and every such feature still asks before it does something (switching accounts: only as decision 63 says). Files and presets never switch them on.
62. **A setting shows the real thing** (owner, 2026-12-24): a clip of the built extension on Roblox's page, filmed with made-up people (`scripts/clips`), never a drawing.
63. **Switching accounts never asks "are you sure?"** (owner, 2026-12-25): one press switches or adds. 1.2.0 asked whenever the browser wasn't sure the window was in plain sight, and on a busy computer it never was, so nobody could switch. What it guarded is small: a script on Roblox's page can sign you out by itself anyway, and a tricked press only switches to another of your own saved logins, saves the current one, or signs out here to add one (which saves it first). The worker still answers only our own window (its secret, its frame) and real presses. Only a login that isn't saved is asked about, once.
