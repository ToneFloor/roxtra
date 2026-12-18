// Home section manager (src/shared/homeLayout.ts): section keys, ordering with unknown sections, migration from home.order/hideEvent.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/homeLayout.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// ── a tiny stand-in for the few Element APIs the keys use (direct children only) ──
const el = ({ id = "", cls = "", head = null, h2 = null, hero = false } = {}) => ({
  id, className: cls, classList: { contains: (c) => cls.split(/\s+/).includes(c) },
  querySelector: (sel) => {
    if (sel.includes("section-header-title-subtitle-container")) return head && { getAttribute: (a) => head[a] ?? null, textContent: head.text ?? "" };
    if (sel === "h2,h3") return h2 == null ? null : { textContent: h2 };
    if (sel.includes("hero-unit")) return hero ? {} : null;
    return null;
  },
});
const sort = (name, label = name) => el({ cls: "game-sort-carousel-wrapper", head: { href: `https://www.roblox.com/charts/v2/${name}?page=homePage`, "aria-label": label, text: label } });
const live = () => [
  el({ cls: "friend-carousel-container" }), el({ id: "rx-home" }),
  el({ cls: "sdui-feed-item-container", hero: true }),
  el({ h2: "  Recommended   For You " }),
  sort("Continue"), sort("StandoutGames", "Standout Games"),
  el({ h2: "Recommended For You" }),
  sort("Favorites"), el({ cls: "sg-system-feedback" }),
];

// ── keys ──
assert.equal(m.sectionKey(el({ cls: "x friend-carousel-container" })), "friends");
assert.equal(m.sectionKey(el({ id: "rx-motd" })), "greeting");
assert.equal(m.sectionKey(el({ id: "rx-home" })), "roxtra");
assert.equal(m.sectionKey(el({ cls: "sdui-feed-item-container", hero: true })), "event");
assert.equal(m.sectionKey(el({ cls: "sdui-feed-item-container", h2: "Sponsored" })), "text:sponsored", "a feed item without the hero unit is not the banner");
assert.equal(m.sectionKey(sort("Continue", "Weiterspielen")), "sort:continue", "sort rows are keyed by the /charts/v2 name, not the (translated) title");
assert.equal(m.sectionKey(el({ cls: "game-sort-carousel-wrapper", head: { "aria-label": "Today's Picks" } })), "text:today's picks", "no link: the title");
assert.equal(m.sectionKey(el({ h2: 'Evil"] {x} \\' })), "text:evil ] {x}", "quotes and backslashes never reach a key");
assert.equal(m.sectionKey(el({ cls: "sg-system-feedback" })), null, "unnamed sections get no key");
assert.equal(m.sectionLabel(sort("StandoutGames", ""), "sort:standoutgames"), "Standout Games", "label from the sort name, spaced");
assert.equal(m.sectionLabel(el({ id: "rx-home" }), "roxtra"), "ROXTRA panels");

// repeated titles are numbered, so each copy can be moved/hidden on its own
const wrap = { children: live() };
const keys = m.liveSections(wrap).map((x) => x.key);
assert.deepEqual(keys, ["friends", "roxtra", "event", "text:recommended for you", "sort:continue", "sort:standoutgames", "text:recommended for you#2", "sort:favorites", null]);
assert.deepEqual(m.liveLabeled(wrap).map((x) => x.label), ["Friends", "ROXTRA panels", "Event banner", "Recommended For You", "Continue", "Standout Games", "Recommended For You (2)", "Favorites"]);
assert.deepEqual(m.numberKeys(["a", null, "a", "b", "a"]), ["a", null, "a#2", "b", "a#3"]);
// the wrapper is the parent of the friends row, never the container itself
const container = { matches: (s) => s === ".game-home-page-container", closest: () => container };
const inner = { matches: () => false, closest: (s) => (s === ".game-home-page-container" ? container : null) };
assert.equal(m.sectionWrap({ parentElement: inner }), inner);
assert.equal(m.sectionWrap({ parentElement: container }), null);
assert.equal(m.sectionWrap(null), null);

// ── migration / defaults (no saved layout: the two old switches decide) ──
const none = m.homeFrom(undefined);
assert.deepEqual(m.homePlan(none, true, true), { order: m.DEFAULT_ORDER, hidden: ["event"] }, "defaults: Continue + Favorites lifted, banner hidden");
assert.deepEqual(m.homePlan(none, false, true), { order: [], hidden: ["event"] });
assert.deepEqual(m.homePlan(none, true, false), { order: m.DEFAULT_ORDER, hidden: [] });
assert.equal(m.homePlan(none, false, false), null, "both off and nothing saved: Roblox untouched");
// the first editor saved "text:" keys at the wrong level: ignored, the defaults apply
const legacy = m.homeFrom({ v: 1, home: { order: ["text:friends (189)", "text:continue"], hidden: ["text:recommended for you"] } });
assert.deepEqual(m.homePlan(legacy, true, true), { order: m.DEFAULT_ORDER, hidden: ["event"] });
// junk and CSS-breaking keys are dropped
const dirty = m.homeFrom({ home: { order: ["friends", 5, "", 'x"]{}', "a\\b", "sort:continue"], hidden: "nope" } });
assert.deepEqual(dirty, { order: ["friends", "sort:continue"], hidden: [], links: [] });

// ── a saved layout wins over home.order; the banner keeps its own switch ──
const saved = m.homeFrom({ home: { order: ["sort:favorites", "friends", "event", "sort:continue"], hidden: ["sort:continue", "event"] } });
assert.deepEqual(m.homePlan(saved, true, false), { order: ["sort:favorites", "friends", "event", "sort:continue"], hidden: ["sort:continue"] }, "saved 'event' hidden is ignored: home.hideEvent decides");
assert.deepEqual(m.homePlan(saved, false, true).hidden, ["sort:continue", "event"]);

// ── ordering merge with unknown sections ──
const labeled = m.liveLabeled(wrap);
const entries = m.homeEntries(m.homePlan(saved, true, true), labeled);
assert.deepEqual(entries.map((e) => e.key), [
  "roxtra",                      // ROXTRA's own box not in the saved order: stays on top
  "sort:favorites", "friends", "event", "sort:continue", // the user's order
  "text:recommended for you", "sort:standoutgames", "text:recommended for you#2", // unknown: Roblox's relative order, below
]);
assert.deepEqual(entries.filter((e) => e.hidden).map((e) => e.key), ["event", "sort:continue"]);
// with ROXTRA's default and a greeting present
const withGreeting = [{ key: "friends", label: "Friends" }, { key: "greeting", label: "Retro greeting" }, { key: "sort:standoutgames", label: "Standout Games" }, { key: "sort:favorites", label: "Favorites" }, { key: "sort:continue", label: "Continue" }];
assert.deepEqual(m.homeEntries(m.homePlan(none, true, false), withGreeting).map((e) => e.key), ["greeting", "friends", "sort:continue", "sort:favorites", "sort:standoutgames"]);
assert.deepEqual(m.homeEntries(null, withGreeting).map((e) => e.key), ["greeting", "friends", "sort:standoutgames", "sort:favorites", "sort:continue"], "no plan: ROXTRA's boxes first, then Roblox's order");
// saving the editor's list round-trips (and never stores the banner as hidden)
const back = m.toSaved(entries);
assert.deepEqual(back.order, entries.map((e) => e.key));
assert.deepEqual(back.hidden, ["sort:continue"]);
assert.deepEqual(m.homeFrom({ home: back }).order, back.order);

// ── CSS: tags only, never :has(); unknown sections share one order after the placed ones ──
const css = m.homeCss(m.homePlan(saved, true, true), "[data-rx-ho]");
assert.ok(!css.includes(":has("), "no :has()");
assert.match(css, /\[data-rx-ho\]\{display:flex;flex-direction:column\}\[data-rx-ho\]>\*\{order:5\}/);
assert.match(css, /\[data-rx-ho\]>\[data-rx-hs="sort:favorites"\]\{order:1\}/);
assert.match(css, /\[data-rx-ho\]>\[data-rx-hs="sort:continue"\]\{order:4\}/);
assert.match(css, /\[data-rx-hs="greeting"\]\{order:-2\}/, "greeting (not placed) on top");
assert.match(css, /\[data-rx-hs="roxtra"\]\{order:-1\}/, "ROXTRA panels (not placed) on top");
assert.match(css, /\[data-rx-ho\]>\[data-rx-hs="sort:continue"\],\[data-rx-ho\]>\[data-rx-hs="event"\]\{display:none!important\}/);
const placedTop = m.homeCss({ order: ["friends", "greeting"], hidden: [] }, "W");
assert.ok(!/greeting"\]\{order:-/.test(placedTop) && /greeting"\]\{order:2\}/.test(placedTop), "a greeting the user placed follows the user's order");
assert.equal(m.homeCss({ order: [], hidden: ["event"] }, "W"), 'W>[data-rx-hs="event"]{display:none!important}', "banner only: no flex, no order");
assert.equal(m.homeCss(null, "W"), "");
console.log("homelayout: ok");
