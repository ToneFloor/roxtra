// Port of test/unit/optionsearch.test.mjs, assertions unchanged, on the new registry and the new search and model files.
// Breaks if: a search misses words, nesting loses a setting, or a child stays usable while a parent is off.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const { SETTINGS, GROUPS } = await load("", { code: `export { SETTINGS } from "./core/settings/registry"; export { GROUPS } from "./core/settings/types";` });
const { build } = await load("features/settings-ui/words.ts"), data = build();
// the areas' files are joined in any order; the page's order is the one words.ts makes, and it is what the old list order meant
const OPTIONS = data.settings.map((o) => SETTINGS.find((s) => s.id === o.id));
const S = await load("features/settings-ui/search.ts"), M = await load("features/settings-ui/model.ts");
const DEFAULTS = Object.fromEntries(OPTIONS.map((o) => [o.id, o.default]));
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
  const ord = M.order(opts);
  assert.equal(ord.length, opts.length, "no option lost or duplicated in " + g);
  assert.equal(new Set(ord.map((r) => r.opt.id)).size, opts.length);
  const pos = new Map(ord.map((r, i) => [r.opt.id, i]));
  for (const r of ord) if (r.opt.parent && pos.has(r.opt.parent)) {
    assert.ok(pos.get(r.opt.parent) < pos.get(r.opt.id), `${r.opt.id} sits after its parent`);
    assert.equal(r.depth, ord[pos.get(r.opt.parent)].depth + 1);
  }
}
const av = M.order(OPTIONS.filter((o) => o.group === "Avatar")).map((r) => r.opt.id);
assert.deepEqual(av.slice(0, 6), ["peek.enabled", "peek.delay", "peek.outfits", "peek.groups", "profile.wearing", "profile.prices"]);
assert.ok(av.indexOf("outfits.cost") === av.indexOf("profile.prices") + 1);
// cycles and unknown parents do not lose options
const cyc = M.order([{ id: "a", parent: "b", group: "g", label: "a", type: "toggle", default: true }, { id: "b", parent: "a", group: "g", label: "b", type: "toggle", default: true }, { id: "c", parent: "nope", group: "g", label: "c", type: "toggle", default: true }]);
assert.deepEqual(cyc.map((r) => r.opt.id).sort(), ["a", "b", "c"]);
// every declared parent exists and no parent chain loops
for (const o of OPTIONS) if (o.parent) { assert.ok(byId.has(o.parent), o.id + " parent exists"); let x = o, n = 0; while (x.parent && n < 12) { x = byId.get(x.parent); n++; } assert.ok(n < 12, "no loop " + o.id); }

// ── active / disabled ──
const cur = { ...DEFAULTS };
assert.equal(M.isActive(byId.get("peek.delay"), cur, byId), true);
assert.equal(M.isActive(byId.get("peek.delay"), { ...cur, "peek.enabled": false }, byId), false, "child off when parent off");
assert.equal(M.isActive(byId.get("outfits.cost"), { ...cur, "profile.wearing": false }, byId), false, "grandchild off when grandparent off");
assert.equal(M.isActive(byId.get("outfits.cost"), { ...cur, "profile.prices": false }, byId), false);
assert.equal(M.blocker(byId.get("outfits.cost"), { ...cur, "profile.wearing": false }, byId).id, "profile.wearing");
assert.equal(M.blocker(byId.get("peek.delay"), cur, byId), undefined);
assert.equal(M.blocker(byId.get("search.navPower"), { ...cur, "search.enabled": false }, byId)?.id, "search.enabled");
assert.equal(M.isActive(byId.get("peek.enabled"), { ...cur, "peek.enabled": false }, byId), true, "a root is never disabled");
assert.equal(M.isActive(byId.get("streamer.p.robux"), { ...cur, "streamer.preset": "custom" }, byId), true);
assert.equal(M.isActive(byId.get("streamer.p.robux"), { ...cur, "streamer.preset": "off" }, byId), false, "select-valued parent");
assert.equal(M.isActive(byId.get("trades.live"), { ...cur, "trades.rules": true, "trades.insights": false }, byId), false);

// ── changed ──
assert.equal(M.isChanged(byId.get("peek.enabled"), cur), false);
assert.equal(M.isChanged(byId.get("peek.enabled"), { ...cur, "peek.enabled": false }), true);


// ── new: what the page really searches (its own words, each word once) ──
for (const o of OPTIONS) {
  const { words } = data.more[o.id], title = data.settings.find((x) => x.id === o.id).title;
  assert.ok(S.matches(words, title), `${o.id} is found by its title "${title}"`);
  assert.ok(S.matches(words, o.label), `${o.id} is found by its old label "${o.label}"`);
}
assert.ok(S.matches(data.more["servers.joinMode"].words, "Roblox chooses"), "the page's own choice names are searched");
assert.ok(!S.matches(data.more["peek.enabled"].words, "ards"), "still word starts only");

// ── the words the old browser scripts type ──
const found = (q) => OPTIONS.filter((o) => S.matches(data.more[o.id].words, q)).map((o) => o.id);
for (const [q, id] of [["dry run", "trades.rules"], ["decline flagged", "trades.live"], ["magnifying glass", "search.button"], ["continue in power search", "search.navPower"], ["custom css", "adv.customCss"], ["hide ads", "ui.hideAds"], ["server", "servers.enabled"], ["hover", "peek.enabled"]])
  assert.ok(found(q).includes(id), `"${q}" finds ${id}, got ${found(q).slice(0, 6)}`);
assert.ok(found("privacy").length > 0);
assert.equal(found("2-step").length, 0, "only Roblox's own security page is about that");
assert.ok(found("hover").length < OPTIONS.length / 4, `"hover" stays narrow: ${found("hover").length}`);
