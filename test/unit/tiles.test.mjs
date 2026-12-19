// Game tile hover buttons: pure helpers (src/shared/tiles.ts).
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/tiles.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// ── settings: master switch gates every button; nothing on = off ──
const all = Object.fromEntries(Object.values(m.TILE_KEYS).map((k) => [k, true]));
assert.deepEqual(m.tileCfg(all), { on: true, playlist: true, hide: true, random: true, play: true, info: true, servers: true, friends: true });
const off = m.tileCfg({ ...all, "discover.tileButtons": false });
assert.ok(Object.values(off).every((v) => v === false), "master off turns every button off");
assert.equal(m.tileCfg({ "discover.tileButtons": true }).on, false, "master on with no button on behaves as off");
assert.equal(m.tileCfg({}).on, false);
const noPlay = m.tileCfg({ ...all, "discover.tilePlay": false });
assert.equal(noPlay.play, false); assert.equal(noPlay.on, true);
assert.equal(m.tileCfg({ ...all, "discover.tileHide": "yes" }).hide, false, "only a real true turns a button on");
assert.notEqual(m.cfgKey(m.tileCfg(all)), m.cfgKey(noPlay));
assert.equal(m.cfgKey(m.tileCfg(all)), m.cfgKey(m.tileCfg({ ...all })));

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

assert.deepEqual(m.stackOf([1, 2, 3, 4, 5]), { shown: [1, 2, 3], more: 2 });
assert.deepEqual(m.stackOf([1]), { shown: [1], more: 0 });
assert.deepEqual(m.stackOf([], 3), { shown: [], more: 0 });

assert.equal(m.isStale(undefined, 1000), true);
assert.equal(m.isStale(1000, 1000 + m.PRESENCE_STALE_MS), false);
assert.equal(m.isStale(1000, 1001 + m.PRESENCE_STALE_MS), true);

// ── hidden tiles CSS ──
assert.equal(m.hiddenTileCss([]), "");
const css = m.hiddenTileCss([{ universeId: 5, at: 1 }, { universeId: 7, at: 3 }, { universeId: "x" }]);
assert.match(css, /^li\.game-card:has\(a\.game-card-link\[id="7"\]\)/, "newest first");
assert.ok(css.includes('a[href*="universeId=5&"]') && css.includes('a[href$="universeId=5"]'), "SDUI tiles by the universeId parameter");
assert.ok(!css.includes("universeId=x"), "bad ids dropped");
assert.ok(css.endsWith("{display:none!important}"));
const capped = m.hiddenTileCss(Array.from({ length: 10 }, (_, i) => ({ universeId: i + 1, at: i })), 3);
assert.ok(capped.includes('id="10"') && capped.includes('id="8"') && !capped.includes('id="7"'), "cap keeps the most recent");
// "universeId=5&" must not also hide universe 55: the selector ends at & or the end of the link
assert.ok(!/universeId=5"\]/.test(css.replace('a[href$="universeId=5"]', "")));

// ── links and counts ──
assert.equal(m.serversUrl(920587237), "https://www.roblox.com/games/920587237/#!/game-instances");
assert.equal(m.startUrl, undefined, "Play launches through shared/launch.ts joinGame (robloxlaunch.test.mjs)");
assert.equal(m.shortCount(0), "0");
assert.equal(m.shortCount(999), "999");
assert.equal(m.shortCount(1234), "1.2K");
assert.equal(m.shortCount(99999), "99.9K");
assert.equal(m.shortCount(123456), "123K");
assert.equal(m.shortCount(2_500_000), "2.5M");
assert.equal(m.shortCount(7_100_000_000), "7.1B");
assert.equal(m.shortCount(null), "-");
assert.equal(m.shortCount(-1), "-");
console.log("tiles: ok");
