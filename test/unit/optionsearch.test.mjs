import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const { OPTIONS, GROUPS, DEFAULTS } = await load("src/shared/settings.ts");
const S = await load("src/shared/optionsearch.ts");
const byId = new Map(OPTIONS.map((o) => [o.id, o]));
const hay = (id) => S.haystack(byId.get(id));
const find = (q) => OPTIONS.filter((o) => S.matches(S.haystack(o), q)).map((o) => o.id);

// ── matching ──
assert.ok(S.matches(hay("peek.enabled"), "hover"));
assert.ok(S.matches(hay("peek.enabled"), "HOVER Preview"), "case-insensitive, all tokens");
assert.ok(S.matches(hay("peek.enabled"), "hov prev"), "word-start prefixes");
assert.ok(!S.matches(hay("peek.enabled"), "hover zzzqq"), "every token must match (AND)");
assert.ok(!S.matches(hay("peek.enabled"), "over"), "matches word starts, not the middle of words");
assert.ok(S.matches(hay("peek.enabled"), ""), "empty query matches all");
assert.ok(S.matches(hay("peek.enabled"), "   "), "blank query matches all");
assert.ok(S.matches(hay("theme.amoled"), "night"), "keywords are searched");
assert.ok(S.matches(hay("theme.font"), "Verdana"), "dropdown choices are searched");
assert.ok(S.matches(hay("theme.amoled"), "appearance"), "group name is searched");
assert.ok(S.matches(hay("trades.insights"), "/trades") || S.matches(hay("trades.insights"), "trades"), "page is searched");
assert.deepEqual(find("zzzzqqq"), [], "no results for nonsense");
assert.ok(find("amoled").includes("theme.amoled") && find("amoled").length < 4);
assert.ok(find("decline").includes("trades.live") && find("decline").includes("trades.rules"));
assert.ok(find("unfriend").includes("friends.bulkUnfriend"));
assert.ok(find("friend").length > find("friend unfriend").length, "more tokens narrow the result");
assert.ok(find("").length === OPTIONS.length);
assert.ok(!S.matches(S.haystack({ id: "x", group: "G", label: "Alpha", type: "toggle", default: false }), "beta"), "synthetic miss");

// ── highlight ──
const hl = (t, q) => S.highlightRanges(t, q).map(([a, b]) => t.slice(a, b));
assert.deepEqual(hl("Hover preview on players", "hov prev"), ["Hov", "prev"], "highlights what was typed");
assert.deepEqual(hl("Hover preview", "hover"), ["Hover"]);
assert.deepEqual(hl("Hover preview", "hover hover"), ["Hover"], "no duplicates");
assert.deepEqual(hl("Hover preview", "hov hover"), ["Hover"], "overlapping tokens merge");
assert.deepEqual(hl("Hover preview", "ov"), [], "only word starts");
assert.deepEqual(hl("Hover preview", ""), []);
assert.deepEqual(hl("Trade-offs (R$ 5)", "trade r"), ["Trade", "R"], "punctuation is not part of a word");
assert.deepEqual(S.highlightRanges("abcabc", "ab"), [[0, 2]], "second 'ab' is not a word start");
assert.deepEqual(hl("a.b", "a b"), ["a", "b"]);

// ── one-liner ──
const sd = S.splitDesc("Short sentence. And more detail here.");
assert.deepEqual(sd, { short: "Short sentence.", rest: "And more detail here." });
assert.deepEqual(S.splitDesc(undefined), { short: "", rest: "" });
const long = "A ".repeat(200).trim() + ". Second.";
const sl = S.splitDesc(long);
assert.ok(sl.short.length <= 151 && sl.short.endsWith("\u2026") && sl.rest.length > sl.short.length, "long first sentence is capped and the full text stays in 'more'");
assert.equal(S.splitDesc("Costs R$ 5. x").short, "Costs R$ 5. x", "lowercase after a full stop is not a sentence end");
for (const o of OPTIONS) { const d = S.splitDesc(o.desc); assert.ok(o.desc ? d.short.length > 0 : true); assert.ok(d.short.length <= 151); }
assert.ok(OPTIONS.every((o) => o.desc), "every option has a description for the always-visible line");

// ── ordering and nesting ──
const eachGroup = GROUPS.map((g) => [g, OPTIONS.filter((o) => o.group === g)]);
for (const [g, opts] of eachGroup) {
  const ord = S.orderGroup(opts);
  assert.equal(ord.length, opts.length, "no option lost or duplicated in " + g);
  assert.equal(new Set(ord.map((r) => r.opt.id)).size, opts.length);
  const pos = new Map(ord.map((r, i) => [r.opt.id, i]));
  for (const r of ord) if (r.opt.parent && pos.has(r.opt.parent)) {
    assert.ok(pos.get(r.opt.parent) < pos.get(r.opt.id), `${r.opt.id} sits after its parent`);
    assert.equal(r.depth, ord[pos.get(r.opt.parent)].depth + 1);
  }
}
const av = S.orderGroup(OPTIONS.filter((o) => o.group === "Avatar")).map((r) => r.opt.id);
assert.deepEqual(av.slice(0, 6), ["peek.enabled", "peek.delay", "peek.outfits", "peek.groups", "profile.wearing", "profile.prices"]);
assert.ok(av.indexOf("outfits.cost") === av.indexOf("profile.prices") + 1);
// cycles and unknown parents do not lose options
const cyc = S.orderGroup([{ id: "a", parent: "b", group: "g", label: "a", type: "toggle", default: true }, { id: "b", parent: "a", group: "g", label: "b", type: "toggle", default: true }, { id: "c", parent: "nope", group: "g", label: "c", type: "toggle", default: true }]);
assert.deepEqual(cyc.map((r) => r.opt.id).sort(), ["a", "b", "c"]);
// every declared parent exists and no parent chain loops
for (const o of OPTIONS) if (o.parent) { assert.ok(byId.has(o.parent), o.id + " parent exists"); let x = o, n = 0; while (x.parent && n < 12) { x = byId.get(x.parent); n++; } assert.ok(n < 12, "no loop " + o.id); }

// ── active / disabled ──
const cur = { ...DEFAULTS };
assert.equal(S.isActive(byId.get("peek.delay"), cur, byId), true);
assert.equal(S.isActive(byId.get("peek.delay"), { ...cur, "peek.enabled": false }, byId), false, "child off when parent off");
assert.equal(S.isActive(byId.get("outfits.cost"), { ...cur, "profile.wearing": false }, byId), false, "grandchild off when grandparent off");
assert.equal(S.isActive(byId.get("outfits.cost"), { ...cur, "profile.prices": false }, byId), false);
assert.equal(S.blockingParent(byId.get("outfits.cost"), { ...cur, "profile.wearing": false }, byId).id, "profile.wearing");
assert.equal(S.blockingParent(byId.get("peek.delay"), cur, byId), undefined);
assert.equal(S.blockingParent(byId.get("search.navPower"), { ...cur, "search.enabled": false }, byId)?.id, "search.enabled");
assert.equal(S.isActive(byId.get("peek.enabled"), { ...cur, "peek.enabled": false }, byId), true, "a root is never disabled");
assert.equal(S.isActive(byId.get("streamer.p.robux"), { ...cur, "streamer.preset": "custom" }, byId), true);
assert.equal(S.isActive(byId.get("streamer.p.robux"), { ...cur, "streamer.preset": "off" }, byId), false, "select-valued parent");
assert.equal(S.isActive(byId.get("trades.live"), { ...cur, "trades.rules": true, "trades.insights": false }, byId), false);

// ── changed ──
assert.equal(S.isChanged(byId.get("peek.enabled"), cur), false);
assert.equal(S.isChanged(byId.get("peek.enabled"), { ...cur, "peek.enabled": false }), true);

console.log("optionsearch.test.mjs ok");
