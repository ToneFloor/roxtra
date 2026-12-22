// What a view shows, what a row says when it can't be used, which switches the popup offers, and which settings have an example.
// Breaks if: a found child loses its parent, an edit makes its own row vanish, a blocked row points nowhere, the popup offers switches of
// another page, an example is missing or shows the account's data while streamer mode hides something.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { load } from "../kit.mjs";
const M = await load("features/settings-ui/model.ts"), P = await load("features/settings-ui/view/pick.ts"), { build } = await load("features/settings-ui/words.ts"), { switchesFor } = await load("features/settings-ui/popup/match.ts");
const data = build(), opts = data.settings, map = new Map(opts.map((o) => [o.id, o])), DEFAULTS = Object.fromEntries(opts.map((o) => [o.id, o.default]));
const inRoblox = opts.filter((o) => !M.fullPageOnly(o)), here = new Map(inRoblox.map((o) => [o.id, o]));
const pick = (o) => P.pick({ where: "quick", what: "", opts, map, cur: DEFAULTS, more: data.more, unfolded: new Set(), busy: () => false, ...o });

test("Quick settings: the short list, and children only when unfolded", () => {
  assert.deepEqual([...pick({}).show], [...M.QUICK]);
  const id = M.QUICK.find((q) => P.childrenOf(q, opts).length), open = pick({ unfolded: new Set([id]) }).show;
  for (const kid of P.childrenOf(id, opts)) assert.ok(open.has(kid), kid);
});
test("search: a found child brings its parents along, marked as context", () => {
  const kid = opts.find((o) => o.parent && map.get(o.parent)?.parent), got = pick({ where: "search", what: kid.title });
  assert.ok(got.show.has(kid.id));
  for (let p = kid.parent; p; p = map.get(p)?.parent) assert.ok(got.show.has(p) || got.context.has(p), p);
  assert.equal([...got.context].filter((id) => got.show.has(id)).length, 0);
  assert.equal(pick({ where: "search", what: "zzzzqqq" }).show.size, 0);
});
test("Your changes: only what differs, and a row that is being edited stays", () => {
  const cur = { ...DEFAULTS, "peek.delay": 700 };
  assert.deepEqual([...pick({ where: "changed", cur }).show], ["peek.delay"]);
  assert.deepEqual([...pick({ where: "changed", busy: (id) => id === "peek.delay" }).show], ["peek.delay"]);
});
test("a blocked setting says what to turn on, and where to find it when it is not here", () => {
  const kid = opts.find((o) => o.parent && map.get(o.parent).type === "toggle" && !map.get(o.parent).parent && !o.requires && o.parentValue == null), off = { ...DEFAULTS, [kid.parent]: false };
  assert.deepEqual(P.blockText(kid, off, map, map), { text: `Turn on ${map.get(kid.parent).title}`, to: kid.parent });
  assert.equal(P.blockText(kid, { ...off, [kid.parent]: true }, map, map), null);
  const without = new Map(map); without.delete(kid.parent);
  assert.deepEqual(P.blockText(kid, off, map, without), { text: `Requires ${map.get(kid.parent).title} in full Roxtra settings`, to: null });
  assert.match(P.blockText(map.get("streamer.p.robux"), DEFAULTS, map, map).text, /^Choose Custom in /);
  assert.match(P.blockText(map.get("look.accent"), DEFAULTS, map, map).text, /^Choose another option in /, "many choices do not fit one line");
});
test("the panel in Roblox's page has no account action and no custom CSS", () => {
  assert.equal(inRoblox.filter((o) => o.risk === "acts-on-account" || o.id === "adv.customCss").length, 0);
  assert.ok(inRoblox.length > 250 && here.has("peek.enabled"));
});

test("popup: the switches of this page, whatever the language or the old name of the address", () => {
  const on = (url) => switchesFor(url, data.popup).map((o) => o.page), all = (url, ...pages) => { const got = on(url); assert.ok(got.length, url); assert.deepEqual([...new Set(got)].filter((p) => !pages.includes(p)), [], url); };
  all("https://www.roblox.com/games/1818/home", "/games"); all("https://www.roblox.com/de/games/1818/x", "/games"); all("https://www.roblox.com/pt-br/home", "/home");
  all("https://www.roblox.com/users/42/profile", "/profile"); all("https://www.roblox.com/users/42/friends", "/friends"); all("https://www.roblox.com/my/avatar", "/my/avatar");
  all("https://www.roblox.com/groups/configure?id=1", "/communities", "/communities/configure"); all("https://www.roblox.com/discover", "/charts");
  assert.ok(switchesFor("https://www.roblox.com/users/friends", data.popup).some((o) => o.page === "/users/friends"), "registered under the real address");
  for (const url of ["", "junk", "chrome://settings", "https://www.roblox.com.evil.example/games/1", "http://www.roblox.com/games/1", "https://create.roblox.com/home", "https://www.roblox.com/gamesx"]) assert.deepEqual(on(url), [], url);
  const by = new Map(opts.map((o) => [o.id, o]));
  for (const o of data.popup) assert.ok(by.get(o.id).type === "toggle" && !by.get(o.id).parent, o.id);
});

test("examples: the same 72 settings as 0.8.0, each with a picture to draw", async () => {
  const { PREVIEWS } = await load("features/settings-ui/previews/ids.ts"), { sceneOf } = await load("features/settings-ui/previews/scenes.ts");
  assert.equal(new Set(PREVIEWS).size, 72); assert.equal(PREVIEWS.length, 72);
  for (const id of PREVIEWS) { assert.ok(map.has(id), id); assert.ok(sceneOf(id), id); }
  if (!fs.existsSync("src/options/examples.ts")) return;
  const old = [...fs.readFileSync("src/options/examples.ts", "utf8").matchAll(/^register\(([^;]+)\);/gm)].flatMap((m) => [...m[1].matchAll(/"([\w.]+)"/g)].map((x) => x[1]));
  assert.ok(old.length > 55); assert.deepEqual(old.filter((id) => !PREVIEWS.includes(id)), []);
});
test("examples: an off setting is drawn as if it were on, and says what streamer mode hides", async () => {
  const X = await load(null, { code: `export * from "./features/settings-ui/previews/index";`, extra: {} }).catch((e) => e);
  if (X instanceof Error) throw X;
  const { values, off } = X.exampleValues("home.usernames", { ...DEFAULTS, "home.usernames": false }, map);
  assert.ok(off && values["home.usernames"] === true);
  assert.equal(X.exampleValues("streamer.preset", { ...DEFAULTS, "streamer.preset": "off", "streamer.last": "recording" }, map).values["streamer.preset"], "recording");
  assert.equal(X.maskText("home.status", "friends", []), null);
  assert.match(X.maskText("home.status", "friends", ["friends"]), /this on Roblox/);
  assert.match(X.maskText("playtime.chip", "roxtra", ["roxtra"]), /playtime on game pages/);
  assert.match(X.maskText("trades.insights", "trades", ["roxtra"]), /Trade insights panel/);
});
test("examples: Roblox's answers are read strictly; unknown is not zero", async () => {
  const D = await load("features/settings-ui/previews/data.ts");
  assert.throws(() => D.parseAvatar({})); assert.throws(() => D.parseGame({ data: [{ id: 1, name: "x" }] })); assert.equal(D.parseGame({ data: [] }), null);
  assert.deepEqual([...D.parsePrices({ data: [{ id: 1, price: 0 }, { id: 2 }, { id: 3, price: 5, isOffSale: true }, { id: 4, price: 90, lowestPrice: 70 }, { id: 5, priceStatus: "Free" }] })], [[1, 0], [4, 70], [5, 0]]);
  assert.equal(D.parseLiked({ data: [{ upVotes: 0, downVotes: 0 }] }), null); assert.equal(D.parseLiked({ data: [{ upVotes: 3, downVotes: 1 }] }), 75);
  assert.equal(D.parseGroups({ data: [{ group: { id: 1, name: "a", memberCount: 5 }, role: { rank: 1 } }, { group: { id: 2, name: "b", memberCount: 6 }, role: { rank: 255 } }] }).id, 2);
});
test("examples: nobody signed in asks nothing more; a failure is not kept for ever, nor asked again at once", async () => {
  const D = await load("features/settings-ui/previews/data.ts"), tick = () => new Promise((r) => setTimeout(r, 5));
  let asked = 0, drawn = 0;
  const ask = { viewer: async () => null, read: async () => { asked++; throw new Error("no"); }, thumb: async () => null, lastPlayed: async () => null };
  const none = D.createData(ask, () => drawn++);
  assert.equal(none.get("me"), "wait"); await tick(); assert.equal(none.get("me"), null); assert.equal(asked, 0); assert.equal(drawn, 1);
  const bad = D.createData({ ...ask, viewer: async () => ({ id: 1, name: "a", display: "A" }) }, () => {});
  assert.equal(bad.get("me"), "wait"); await tick(); assert.equal(bad.get("me"), null); assert.equal(bad.get("me"), null); assert.equal(asked, 1);
});
test("examples: a sign-in check without an answer counts as failed, so it is tried again later; nobody ever signed in is not asked", async () => {
  const { fakeChrome, fakeRoblox } = await import("../kit.mjs");
  const life = { signal: new AbortController().signal };
  globalThis.document = { querySelector: () => null, hidden: false, addEventListener() {} };
  try {
    fakeChrome({ local: { "rx.us.last": 42 } });
    fakeRoblox(() => ({ status: 401, json: {} }));
    const known = (await load("features/settings-ui/previews/ask.ts")).askRoblox(life);
    await assert.rejects(known.viewer());
    const one = fakeRoblox(() => ({ status: 200, json: { id: 42, name: "abc", displayName: "" } }));
    assert.deepEqual(await known.viewer(), { id: 42, name: "abc", display: "abc" });
    assert.equal(one.length, 1, "the answer has the names: no second lookup");
    fakeChrome({ local: {} });
    const asked = fakeRoblox(() => ({ status: 401, json: {} }));
    assert.equal(await (await load("features/settings-ui/previews/ask.ts")).askRoblox(life).viewer(), null); assert.equal(asked.length, 0);
  } finally { delete globalThis.document; }
});
