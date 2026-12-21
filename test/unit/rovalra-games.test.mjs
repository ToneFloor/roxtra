// RoValra game-page ports (2026-12-21): pure logic (shared/rovalraGames.ts) and the registry. The pages: test/e2e-rovalra-games.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const G = await load("src/shared/rovalraGames.ts");
const { OPTIONS } = await load("src/shared/settings.ts");
const NOW = Date.parse("2026-12-21T12:00:00Z");
const ev = (id, start, end, extra = {}) => ({ id, title: "E" + id, eventTime: { startUtc: start, endUtc: end }, ...extra });

test("events: parse, drop unusable ids, order upcoming (live first, then soonest) and past (latest first)", () => {
  const active = G.parseEvents({ data: [
    ev("3", "2026-12-25T00:00:00Z", "2026-12-26T00:00:00Z", { eventCategories: [{ category: "newContent" }], thumbnails: [{ mediaId: 55 }], placeId: 9, userRsvpStatus: "going" }),
    ev("2", "2026-12-22T00:00:00Z", "2026-12-23T00:00:00Z"), ev("1", "2026-12-20T00:00:00Z", "2026-12-28T00:00:00Z"),
    ev("9", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"), ev("../x", "2026-12-22T00:00:00Z", null),
  ] });
  assert.equal(active.length, 4);
  assert.deepEqual([active[0].category, active[0].mediaId, active[0].placeId, active[0].going], ["New Content", 55, 9, true]);
  const old = G.parseEvents({ data: [ev("8", "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z")] });
  const r = G.splitEvents(active, old, NOW);
  assert.deepEqual(r.upcoming.map((e) => e.id), ["1", "2", "3"]);
  assert.deepEqual(r.past.map((e) => e.id), ["9", "8"]);
  assert.equal(G.parseGoing({ counters: { going: 12 } }), 12);
  assert.equal(G.parseGoing({}), null);
  assert.deepEqual(G.parseEvents(null), []);
});

test("trailer: only an approved uploaded video, files only from Roblox hosts", () => {
  assert.equal(G.pickTrailer({ data: [{ assetType: "Image", imageId: 1, approved: true }, { assetType: "Video", videoId: 7, approved: false }] }), null);
  assert.deepEqual(G.pickTrailer({ data: [{ assetType: "YouTubeVideo", approved: true }, { assetType: "GamePreviewVideo", videoId: 7, approved: true }] }), { videoId: 7, assetType: "GamePreviewVideo" });
  assert.equal(G.videoLocation([{ location: "https://c0.rbxcdn.com/abc" }]), "https://c0.rbxcdn.com/abc");
  for (const bad of ["http://c0.rbxcdn.com/a", "https://evil.com/a", "https://rbxcdn.com.evil.com/a", "https://u@c0.rbxcdn.com/a"]) assert.equal(G.videoLocation([{ location: bad }]), "", bad);
  assert.equal(G.videoLocation([{ errors: [{}] }]), "");
  const master = `#EXTM3U\n#EXT-X-DEFINE:NAME="RBX-BASE-URI",VALUE="https://c1.rbxcdn.com/v"\n#EXT-X-STREAM-INF:BANDWIDTH=10\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=900\n{$RBX-BASE-URI}/high.m3u8\n`;
  assert.equal(G.bestStream(master, "https://c0.rbxcdn.com/m/master.m3u8"), "https://c1.rbxcdn.com/v/high.m3u8");
  assert.deepEqual(G.segments(`#EXTM3U\n#EXT-X-MAP:URI="init.webm"\n#EXTINF:1,\ns0.webm\n#EXTINF:1,\nhttps://evil.com/s1.webm\n`, "https://c1.rbxcdn.com/v/high.m3u8"),
    { init: "https://c1.rbxcdn.com/v/init.webm", parts: ["https://c1.rbxcdn.com/v/s0.webm"] });
});

test("offers: available and unexpired only; shop widget: All + categories, Robux packs left out", () => {
  const offer = (title, status, exp) => ({ offerStatus: status, expirationTimeInUTC: exp, presentationData: [{ type: "BANNER", banner: { title, modal: { body: "b" } } }] });
  assert.deepEqual(G.parseOffers({ offers: [offer("A", "AVAILABLE", null), offer("B", "REDEEMED", null), offer("C", "AVAILABLE", "2026-12-01T00:00:00Z"), { offerStatus: "AVAILABLE" }] }, NOW), [{ title: "A", body: "b", expires: null }]);
  const cats = G.parseShopWidget({ categories: [{ id: 1, name: "Boosts", items: [{ type: "Product", id: 5 }, { type: "Robux", id: 9 }] }, { id: 2, name: "VIP", items: [{ type: "GamePass", id: 6 }, { type: "Product", id: 5 }] }] });
  assert.deepEqual(cats.map((c) => [c.name, c.items.map((i) => i.id)]), [["All", [5, 6]], ["Boosts", [5]], ["VIP", [6, 5]]]);
  assert.deepEqual(G.parseShopWidget({}), []);
  assert.deepEqual(G.parseProducts({ developerProducts: [{ ProductId: 5, Name: "Coins", PriceInRobux: 10, IconImageAssetId: 3 }, {}] }), [{ type: "Product", id: 5, name: "Coins", price: 10, iconId: 3 }]);
  assert.deepEqual(G.parsePasses({ gamePasses: [{ id: 6, displayName: "VIP", price: 100, isForSale: true }, { id: 7, name: "Old", price: 5, isForSale: false }] }).map((p) => [p.id, p.price]), [[6, 100], [7, null]]);
});

test("pass record, presence server, created private server", () => {
  const p = G.parsePassInfo({ Name: "VIP", Description: "d", PriceInRobux: 50, IsForSale: false, IconImageAssetId: 3, Creator: { Name: "g", CreatorTargetId: 4, CreatorType: "Group" } });
  assert.deepEqual([p.price, p.creator.group, G.priceText(p.price), G.priceText(0), G.priceText(1200)], [null, true, "Off sale", "Free", "R$ 1,200"]);
  assert.equal(G.parsePassInfo({}), null);
  const pr = (o) => ({ userPresences: [{ userPresenceType: 2, gameId: "aaaaaaaa-1111", placeId: 5, ...o }] });
  assert.equal(G.presenceServer(pr(), 5), "aaaaaaaa-1111");
  assert.equal(G.presenceServer(pr(), 6), "");
  assert.equal(G.presenceServer(pr({ userPresenceType: 1 }), 5), "");
  assert.equal(G.createdServerId('{"vipServerId":77}'), "77");
  for (const bad of ['{"vipServerId":77,"FailureReason":"x"}', '{"vipServerId":"7/../x"}', "nope", null, {}]) assert.equal(G.createdServerId(bad), "", String(bad));
});

test("registry: defaults and account actions", () => {
  const by = Object.fromEntries(OPTIONS.map((o) => [o.id, o]));
  const want = { "games.events": true, "games.eventsTab": true, "games.eventNotify": false, "games.trailer": false, "games.trailerAutoplay": false, "games.quickOutfits": false,
    "games.joinInfo": true, "games.badgeGrid": true, "games.restrictedPasses": true, "store.shopWidgets": true, "store.offers": true, "servers.psAutoFriends": false, "discover.quickPlayPrivate": true };
  for (const [id, def] of Object.entries(want)) assert.equal(by[id]?.default, def, id);
  for (const id of ["games.eventNotify", "games.quickOutfits", "servers.psAutoFriends"]) assert.equal(by[id].risk, "acts-on-account", id);
  // no RoValra server is ever named in the new code
  for (const f of ["gameEvents", "gameTrailer", "quickOutfits", "badgeGrid", "shopWidgets", "restrictedPasses", "quickPlayPrivate", "psNew", "psNewHook", "joinInfo"]) assert.doesNotMatch(fs.readFileSync(`src/content/${f}.ts`, "utf8"), /rovalra\.com/i, f);
});
