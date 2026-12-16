// Creator dashboard pure logic (src/shared/creator.ts): listing parse, merge, aggregation, ratio, formatting, money, CSV.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/creator.ts"], bundle: true, format: "esm", write: false });
const C = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

test("deep link and urls", () => {
  assert.equal(C.wantsCreator("?roxtra=creator"), true);
  assert.equal(C.wantsCreator("?a=1&roxtra=creator"), true);
  assert.equal(C.wantsCreator("?roxtra=settings"), false);
  assert.equal(C.wantsCreator(""), false);
  assert.equal(C.CREATOR_URL, "https://www.roblox.com/my/account?roxtra=creator");
  assert.equal(C.hubUrl(123), "https://create.roblox.com/dashboard/creations/experiences/123/overview");
  assert.equal(C.gameUrl(55), "https://www.roblox.com/games/55/-");
  assert.equal(C.gameUrl(null), "");
});

test("parseUniverseList: develop and public shapes, archived and bad rows dropped", () => {
  const dev = { data: [
    { id: 1, name: "A", rootPlaceId: 11, isActive: false, isArchived: false, created: "2020-01-02T00:00:00Z", updated: "2021-01-02T00:00:00Z" },
    { id: 2, name: "Old", rootPlaceId: 22, isArchived: true },
    { id: "x", name: "bad" }, null, "junk",
  ] };
  const l = C.parseUniverseList(dev);
  assert.equal(l.length, 1);
  assert.deepEqual({ ...l[0] }, { id: 1, name: "A", placeId: 11, active: false, created: Date.parse("2020-01-02T00:00:00Z"), updated: Date.parse("2021-01-02T00:00:00Z"), visits: null });
  const pub = { data: [{ id: 3, name: "P", rootPlace: { id: 33, type: "Place" }, placeVisits: 900, created: "nope" }] };
  const p = C.parseUniverseList(pub);
  assert.equal(p[0].placeId, 33); assert.equal(p[0].active, null); assert.equal(p[0].visits, 900); assert.equal(p[0].created, null);
  assert.deepEqual(C.parseUniverseList(null), []);
  assert.deepEqual(C.parseUniverseList({ data: "no" }), []);
});

test("mergeGames: details, votes, icons, fallbacks, de-dupe, safe icon urls", () => {
  const list = [
    { id: 1, name: "List A", placeId: 11, active: true, created: 1, updated: 2, visits: 5 },
    { id: 2, name: "List B", placeId: 22, active: false, created: 3, updated: 4, visits: 7 },
    { id: 1, name: "dupe", placeId: 11, active: true, created: 1, updated: 2, visits: 5 },
  ];
  const details = [{ data: [{ id: 1, rootPlaceId: 111, name: "Detail A", playing: 12, visits: 3000, favoritedCount: 40, created: "2020-05-05T00:00:00Z", updated: "2024-05-05T00:00:00Z" }] }];
  const votes = [{ data: [{ id: 1, upVotes: 90, downVotes: 10 }, { id: 2, upVotes: 0, downVotes: 0 }] }];
  const icons = [{ data: [
    { targetId: 1, state: "Completed", imageUrl: "https://tr.rbxcdn.com/abc/50/50/Image/Webp/noFilter" },
    { targetId: 2, state: "Completed", imageUrl: "javascript:alert(1)" },
  ] }];
  const g = C.mergeGames(list, details, votes, icons, new Map([[2, 8]]));
  assert.equal(g.length, 2, "duplicate universe dropped");
  assert.equal(g[0].name, "Detail A"); assert.equal(g[0].placeId, 111); assert.equal(g[0].playing, 12); assert.equal(g[0].visits, 3000);
  assert.equal(g[0].favorites, 40); assert.equal(g[0].up, 90); assert.equal(g[0].down, 10); assert.equal(g[0].created, Date.parse("2020-05-05T00:00:00Z"));
  assert.match(g[0].icon, /^https:\/\/tr\.rbxcdn\.com\//);
  assert.equal(g[1].name, "List B", "listing name kept when details are missing");
  assert.equal(g[1].visits, 7); assert.equal(g[1].favorites, 8, "favourite fallback used"); assert.equal(g[1].icon, null, "non-rbxcdn icon refused");
  assert.equal(g[1].active, false); assert.equal(g[1].created, 3);
  assert.deepEqual(C.needFavFallback(details, [1, 2, 3]), [2, 3]);
});

test("likeRatio, ratioText, totals", () => {
  assert.equal(C.likeRatio(0, 0), null);
  assert.equal(C.likeRatio(3, 1), 0.75);
  assert.equal(C.likeRatio(-5, 5), 0, "negatives count as 0");
  assert.equal(C.ratioText(null), "-");
  assert.equal(C.ratioText(0.75), "75%");
  assert.equal(C.ratioText(0.98765), "98.8%");
  const t = C.totals([
    { universeId: 1, playing: 2, visits: 100, favorites: 5, up: 9, down: 1 },
    { universeId: 2, playing: 3, visits: 50, favorites: 1, up: 1, down: 9 },
  ]);
  assert.deepEqual(t, { count: 2, playing: 5, visits: 150, favorites: 6, up: 10, down: 10, ratio: 0.5 });
  assert.deepEqual(C.totals([]), { count: 0, playing: 0, visits: 0, favorites: 0, up: 0, down: 0, ratio: null });
});

test("sortGames", () => {
  const gs = [
    { universeId: 1, name: "beta", playing: 5, visits: 1, favorites: 0, up: 1, down: 1, created: 10, updated: null },
    { universeId: 2, name: "Alpha", playing: 9, visits: 3, favorites: 0, up: 0, down: 0, created: 30, updated: 5 },
    { universeId: 3, name: "gamma", playing: 5, visits: 2, favorites: 0, up: 9, down: 1, created: 20, updated: 1 },
  ];
  assert.deepEqual(C.sortGames(gs, "playing").map((g) => g.universeId), [2, 1, 3], "desc, ties by id");
  assert.deepEqual(C.sortGames(gs, "name", 1).map((g) => g.name), ["Alpha", "beta", "gamma"]);
  assert.deepEqual(C.sortGames(gs, "ratio").map((g) => g.universeId), [3, 1, 2], "no votes sorts last");
  assert.deepEqual(C.sortGames(gs, "updated").map((g) => g.universeId), [2, 3, 1]);
  assert.notEqual(C.sortGames(gs, "visits"), gs, "returns a copy");
});

test("number formatting", () => {
  assert.equal(C.compact(0), "0"); assert.equal(C.compact(999), "999"); assert.equal(C.compact(1234), "1.2K");
  assert.equal(C.compact(999_999), "1M"); assert.equal(C.compact(1_250_000_000), "1.3B"); assert.equal(C.compact(2000), "2K");
  assert.equal(C.compact(-1500), "-1.5K"); assert.equal(C.compact(NaN), "0");
  assert.equal(C.full(1234567), "1,234,567"); assert.equal(C.full(Infinity), "0");
  assert.equal(C.robux(1500), "R$ 1,500"); assert.equal(C.robux(-20), "-R$ 20");
  assert.equal(C.day(null), "");
  assert.match(C.day(Date.UTC(2026, 0, 15, 12)), /^2026-01-1[45]$/);
});

test("parseGroups: owned first, de-duped, owner by id", () => {
  const resp = { data: [
    { group: { id: 5, name: "Member Club", memberCount: 10, owner: { userId: 99 } }, role: { rank: 1 } },
    { group: { id: 6, name: "Mine", memberCount: 20, owner: { userId: 10 } }, role: { rank: 254 } },
    { group: { id: 7, name: "Also Mine", memberCount: 30, owner: null }, role: { rank: 255 } },
    { group: { id: 7, name: "dupe" }, role: { rank: 1 } },
    { group: { id: 8, name: "Admin Here", owner: { userId: 99 } }, role: { rank: 200 } },
    { group: null }, "bad",
  ] };
  const g = C.parseGroups(resp, 10);
  assert.deepEqual(g.map((x) => [x.id, x.owned]), [[7, true], [6, true], [8, false], [5, false]]);
  assert.equal(g[0].members, 30);
  assert.equal(C.canSeeFinances({ permissions: { groupEconomyPermissions: { viewGroupPayouts: true } } }), true);
  assert.equal(C.canSeeFinances({ permissions: { groupEconomyPermissions: { spendGroupFunds: false } } }), false);
  assert.equal(C.canSeeFinances(null), false);
});

test("money: periods, revenue summary, creator income", () => {
  assert.equal(C.timeFrame("month"), "Month"); assert.equal(C.timeFrame("day"), "Day");
  const r = C.parseRevenue({ itemSaleRobux: 700, pendingRobux: 300, premiumPayouts: 50, adjustmentRobux: -20, zero: 0, note: "x", brandNewRobux: 5 });
  assert.equal(r.pending, 300);
  assert.equal(r.total, 735);
  assert.deepEqual(r.lines.map((l) => l.label), ["Sales of goods", "Engagement payouts", "Roblox adjustments", "Brand New"]);
  assert.deepEqual(C.parseRevenue(null), { pending: null, lines: [], total: 0 });
  assert.equal(C.earnedFromTotals({ salesTotal: 100, groupPayoutsTotal: 50, currencyPurchasesTotal: 999, premiumStipendsTotal: 450, purchasesTotal: -30, licensingPaymentTotal: null }), 150);
  assert.equal(C.earnedFromTotals("x"), 0);
});

test("games CSV: header, quoting, formula guard, CRLF", () => {
  const csv = C.gamesCsv([
    { universeId: 1, placeId: 11, name: '=HYPERLINK("x")', playing: 2, visits: 3, favorites: 4, up: 3, down: 1, created: Date.UTC(2020, 0, 1), updated: null, active: true, icon: null },
    { universeId: 2, placeId: null, name: "Obby, Hard", playing: 0, visits: 0, favorites: 0, up: 0, down: 0, created: null, updated: null, active: null, icon: null },
  ]);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], C.GAMES_CSV_HEADER.join(","));
  assert.equal(lines.length, 4, "header + 2 rows + trailing empty");
  assert.ok(lines[1].startsWith(`1,11,"'=HYPERLINK(""x"")",2,3,4,3,1,0.75,2020-01-01T00:00:00.000Z,,`));
  assert.ok(lines[1].endsWith("https://create.roblox.com/dashboard/creations/experiences/1/overview"));
  assert.ok(lines[2].startsWith('2,,"Obby, Hard",0,0,0,0,0,,'));
  assert.equal(C.csvCell(-5), "-5", "negative numbers are data");
  assert.equal(C.csvCell("-5"), "'-5", "but a leading minus in text is guarded");
});

test("chunk and uniqIds", () => {
  assert.deepEqual(C.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(C.chunk([], 50), []);
  assert.deepEqual(C.uniqIds([{ id: 3 }, { id: 1 }, { id: 3 }]), [3, 1]);
});
