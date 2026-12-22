// Experiences: listing, merge, totals, sorting, numbers, CSV. Ported from test/unit/creator.test.mjs and groupextras.test.mjs.
// Changed on purpose: "no votes" is unknown now, not 0 (plan, decision 15); a listing row has visits null, not left out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const g = await load("features/communities/games.ts"), n = await load("features/communities/format.ts"), p = await load("features/communities/list.ts");
const C = { ...g, ...n, parseUniverseList: g.parseList, mergeGames: g.merge, needFavFallback: g.noFavorites, GAMES_CSV_HEADER: g.CSV_HEAD };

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

test("hidden games and place visits", () => {
  const m = { ...g, totalVisits: (l) => g.sum(l.map((x) => x.placeVisits ?? null)) ?? 0 };
  // visits: missing counts add nothing
  assert.equal(m.totalVisits([{ id: 1, name: "a", placeVisits: 5 }, { id: 2, name: "b" }, { id: 3, name: "c", placeVisits: 1200 }]), 1205);
  assert.equal(m.totalVisits([]), 0);
  assert.equal(g.sum([]), null); assert.equal(g.sum([null, null]), null, "nothing known is unknown, not 0");
  const G = (id, name, v = 0, updated) => ({ id, name, placeVisits: v, updated });
  const all = [G(1, "Pub", 10), G(2, "Secret", 500), G(3, "Alpha", 7), G(4, "Hidden2", 90)];
  assert.deepEqual(m.hiddenOnly(all, [G(1, "Pub"), G(3, "Alpha")]).map((x) => x.id), [2, 4]);
  assert.deepEqual(m.hiddenOnly(all, all), []);
  assert.deepEqual(m.hiddenOnly(all, []).map((x) => x.id), [1, 2, 3, 4]);
  const row = (universeId, name, visits, up, down, playing, updated) => ({ universeId, name, visits, up, down, playing, updated: Date.parse(updated), created: null, favorites: null });
  const games = [row(1, "Pub", 10, 9, 1, 3, "2024-01-01"), row(2, "Secret", 500, 50, 50, 0, "2026-01-01"), row(3, "Alpha", 7, 0, 0, 40, "2023-01-01"), row(4, "Hidden2", 90, 4, 0, 1, "2025-01-01")];
  const ids = (s, d = true) => g.sortGames(games, { ratio: "ratio", players: "playing" }[s] ?? s, d ? -1 : 1).map((x) => x.universeId);
  assert.deepEqual(ids("visits"), [2, 4, 1, 3]);
  assert.deepEqual(ids("name", false), [3, 4, 1, 2]);
  assert.deepEqual(ids("updated"), [2, 4, 1, 3]);
  assert.deepEqual(ids("ratio"), [4, 1, 2, 3]);
  assert.deepEqual(ids("likes"), [2, 1, 4, 3]);
  assert.deepEqual(ids("players"), [3, 1, 4, 2]);
  assert.equal(g.ratioText(g.likeRatio(1, 2)), "33.3%"); assert.equal(g.ratioText(g.likeRatio(0, 0)), "-", "no votes is not 0% liked (old bug 15)");
});

test("a failed details request gives unknown, not 0, and no extra requests (old bugs 10 and 11)", () => {
  const list = g.parseList({ data: [{ id: 1, name: "A" }, { id: 2, name: "B", placeVisits: 7 }] });
  const games = g.merge(list, [], []);
  assert.deepEqual(games.map((x) => [x.playing, x.visits, x.favorites, x.up]), [[null, null, null, null], [null, 7, null, null]]);
  const t = g.totals(games);
  assert.deepEqual([t.playing, t.visits, t.favorites, t.ratio], [null, 7, null, null]);
  assert.equal(g.unread(games), 2);
  assert.deepEqual(g.noFavorites([], []), [], "only ids whose details arrived are asked again");
  assert.equal(n.known(null), "–");
  assert.ok(g.gamesCsv(games).split("\r\n")[1].startsWith("1,,A,,,,,,,"), "unknown is an empty cell");
  assert.deepEqual(g.sortGames([...games], "visits", 1).map((x) => x.universeId), [2, 1], "unknown last, also upwards");
});
