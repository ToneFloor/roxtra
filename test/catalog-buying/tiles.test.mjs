// 0.8.0's checks (test/unit/tiles.test.mjs). Not here: which buttons are on (each feature's own `on`), cfgKey (features restart by themselves) and hiddenTileCss, which is replaced by
// marking tiles; what it proved (newest first and the cap are gone with it, bad ids, "5 never hides 55") is in "hidden tiles" below.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
globalThis.innerHeight = 900;
const m = await load("features/catalog-buying/tiles/logic.ts");

test("0.8.0's checks", () => {
// ── ids from the tile link (both live markups, see docs/port/specs/live-selectors.md) ──
// logged out /charts: href carries placeId + universeId, the link id is the universe
const classic = "https://www.roblox.com/games/16116270224/Dandys-World?appliedFilters=device%253Dcomputer&placeId=16116270224&playContext=gamesPage&position=0&universeId=5569032992";
assert.deepEqual(m.tileIds(classic, "5569032992"), { placeId: 16116270224, universeId: 5569032992 });
assert.deepEqual(m.tileIds("https://www.roblox.com/games/123/Name", "456"), { placeId: 123, universeId: 456 }, "plain link: place from path, universe from the link id");
assert.deepEqual(m.tileIds("https://www.roblox.com/games/123/Name", null), { placeId: 123, universeId: 0 });
assert.deepEqual(m.tileIds("https://www.roblox.com/games/100/A?placeId=100&universeId=9", null), { placeId: 100, universeId: 9 }, "SDUI: both from the query");
assert.deepEqual(m.tileIds("/games/start?placeId=77", "x"), { placeId: 77, universeId: 0 }, "non-numeric link id ignored");
assert.deepEqual(m.tileIds("https://www.roblox.com/games/1/A?xplaceId=5&universeId=12abc", null), { placeId: 1, universeId: 0 }, "no partial parameter matches");
assert.deepEqual(m.tileIds(null, null), { placeId: 0, universeId: 0 });
assert.deepEqual(m.tileIds("https://www.roblox.com/games/-5/A", "0"), { placeId: 0, universeId: 0 });

// ── friends in a game ──
const P = (userId, kind, o = {}) => ({ userId, kind, location: "", placeId: 0, rootPlaceId: 0, universeId: 0, gameId: "", lastOnline: "", ...o });
const pres = [
  P(5, "ingame", { universeId: 99, rootPlaceId: 10, placeId: 11 }),
  P(3, "ingame", { universeId: 99, rootPlaceId: 10, placeId: 10, gameId: "job" }),
  P(4, "online", { universeId: 99 }), // on the website: not playing
  P(6, "ingame", { universeId: 55, rootPlaceId: 20, placeId: 20 }),
  P(7, "ingame", { rootPlaceId: 10 }), // universe hidden by Roblox, root place known
  P(8, "studio", { universeId: 99, rootPlaceId: 10 }),
  P(9, "ingame"), // joins off: no place at all
];
assert.deepEqual(m.friendsInGame(pres, { placeId: 10, universeId: 99 }).map((p) => p.userId), [3, 5, 7], "in-game only, joinable server first, then by id");
assert.deepEqual(m.friendsInGame(pres, { placeId: 0, universeId: 55 }).map((p) => p.userId), [6]);
assert.deepEqual(m.friendsInGame(pres, { placeId: 11, universeId: 0 }).map((p) => p.userId), [5], "a subplace link matches the friend in that place");
assert.deepEqual(m.friendsInGame(pres, { placeId: 0, universeId: 0 }), [], "unknown game matches nobody (0 never equals a hidden id)");
assert.deepEqual(m.friendsInGame(new Map([[3, pres[1]]]).values(), { placeId: 10, universeId: 0 }).map((p) => p.userId), [3], "takes any iterable (the shared Map)");

const crowd = Array.from({ length: 50 }, (_, i) => i + 1), cut = m.stackOf(crowd);
assert.ok(cut.shown.length > 1 && cut.more > 0); assert.deepEqual(cut, { shown: crowd.slice(0, cut.shown.length), more: crowd.length - cut.shown.length });
assert.deepEqual(m.stackOf([1, 2, 3], 2), { shown: [1, 2], more: 1 });
assert.deepEqual(m.stackOf([1]), { shown: [1], more: 0 });
assert.deepEqual(m.stackOf([]), { shown: [], more: 0 });

assert.equal(m.isStale(undefined, 1000), true);
assert.equal(m.isStale(1000, 1000 + m.PRESENCE_STALE_MS), false);
assert.equal(m.isStale(1000, 1001 + m.PRESENCE_STALE_MS), true);

// ── links and counts ──
assert.equal(m.serversUrl(920587237), "https://www.roblox.com/games/920587237/#!/game-instances");
assert.equal(m.startUrl, undefined, "Play launches through shared/launch.ts joinGame (robloxlaunch.test.mjs)");
});

test("Hide and Undo: the last press is what is stored, one save at a time", async () => {
  const saves = []; let go;
  const set = m.lastWins((on) => new Promise((ok) => { saves.push(on); go = ok; }));
  const a = set(true), b = set(false); // breaks if Undo during the save is forgotten
  assert.deepEqual(saves, [true]); go(); await later(); assert.deepEqual(saves, [true, false]); go(); await Promise.all([a, b]);
  void set(true); void set(false); void set(true); go(); await later(); assert.deepEqual(saves, [true, false, true]);
  const bad = m.lastWins(async () => { throw new Error("full"); });
  await assert.rejects(bad(true), /full/); await bad(false); // nothing was stored: nothing to undo
});

test("hidden tiles", async () => {
  const c = fakeChrome(), page = fakePage("https://www.roblox.com/home"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const row = page.el("div"), tile = (u) => page.el("li", { class: "game-card" }, page.el("a", { href: `https://www.roblox.com/games/1/A?placeId=1&universeId=${u}` }));
  const [five, fifty, none] = [tile(5), tile(55), tile("x")]; row.append(five, fifty, none); page.body.append(row); row.getBoundingClientRect = () => ({ top: 0, bottom: 10 });
  const H = await load("", { code: 'export * from "./features/catalog-buying/tiles/gone.shared"; export { hiddenList } from "./features/discover-chat/public";' });
  const gone = () => [five, fifty, none].map((t) => t.getAttribute("data-rx-gone") !== null);
  for (const t of [five, fifty, none]) { t.hasAttribute = (k) => t.getAttribute(k) !== null; t.toggleAttribute = (k, on) => { if (on) t.setAttribute(k, ""); else t.removeAttribute(k); }; }
  const glide = (_, run) => run();
  const { startWorker } = await import("../kit.mjs"); await startWorker();
  H.setStored([5, NaN]); assert.deepEqual(gone(), [true, false, false], "5 never hides 55, a bad id hides nothing");
  H.setStored([]); assert.deepEqual(gone(), [false, false, false]);
  const saving = H.setGone({ universeId: 5, name: "A" }, true, glide); assert.deepEqual(gone(), [true, false, false], "at once, before it is saved");
  await saving; assert.deepEqual(Object.keys((await H.hiddenList()).items), ["5"]);
  await H.setGone({ universeId: 5, name: "A" }, false, glide); assert.deepEqual(gone(), [false, false, false]); assert.deepEqual((await H.hiddenList()).items, {});
  c.storage.local.set = async () => { throw new Error("full"); };
  await assert.rejects(H.setGone({ universeId: 5, name: "A" }, true, glide)); assert.deepEqual(gone(), [false, false, false], "not saved: the tile is back");
});

test("a game's missing id: a 429 ends the lookup at once, and only the next press or hover asks again", { timeout: 20_000 }, async () => {
  fakeChrome(); fakePage();
  const O = await load("features/catalog-buying/tiles/overlay.shared.ts"), ctx = { signal: new AbortController().signal };
  let answer; const asked = fakeRoblox(() => answer);
  for (const [game, headers] of [[{ placeId: 7, universeId: 0, name: "" }, undefined], [{ placeId: 0, universeId: 8, name: "" }, { "retry-after": "1" }]]) {
    asked.length = 0; answer = { status: 429, headers };
    const from = Date.now(); assert.deepEqual(await O.complete(ctx, game), game); assert.ok(Date.now() - from < 500); // breaks without retry: false
    await later(2100); assert.equal(asked.length, 1, "nothing goes out by itself");
    answer = { json: { universeId: 9, data: [{ id: 8, rootPlaceId: 9 }] } };
    const full = await O.complete(ctx, game); assert.deepEqual([full.placeId, full.universeId], [game.placeId || 9, game.universeId || 9]); assert.equal(asked.length, 2);
  }
});
