// What a search and "Your changes" show, what a row says when it can't be used, whose clip stands beside it, and which switches the popup offers.
// Breaks if: a found child loses its parent, an edit makes its own row vanish, a blocked row points nowhere, a setting shows no clip or a wrong one, or
// the popup offers switches of another page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const P = await load("features/settings-ui/view/pick.ts"), { build } = await load("features/settings-ui/words.ts"), { switchesFor } = await load("features/settings-ui/popup/match.ts");
const data = build(["peek.enabled", "peek.outfits"]), opts = data.settings, map = new Map(opts.map((o) => [o.id, o])), DEFAULTS = Object.fromEntries(opts.map((o) => [o.id, o.default]));
const pick = (o) => P.pick({ q: null, opts, map, cur: DEFAULTS, more: data.more, busy: () => false, ...o });

test("search: a found child brings its parents along, marked as context", () => {
  const kid = opts.find((o) => o.parent && map.get(o.parent)?.parent), got = pick({ q: kid.title });
  assert.ok(got.show.has(kid.id));
  for (let p = kid.parent; p; p = map.get(p)?.parent) assert.ok(got.show.has(p) || got.context.has(p), p);
  assert.equal([...got.context].filter((id) => got.show.has(id)).length, 0);
  assert.equal(pick({ q: "zzzzqqq" }).show.size, 0);
});
test("search: the line under a found setting has the word that found it", () => {
  const o = map.get("theme.font"), c = o.choices.at(-1).label;
  assert.equal(P.foundText(o, o.title, ""), o.short); assert.ok(P.foundText(o, c, "").includes(c));
  assert.equal(P.foundText(o, "blueberry", "One sentence. A blueberry is here. Another one."), "A blueberry is here.");
});
test("Your changes: only what differs, and a row that is being edited stays", () => {
  assert.equal(pick({}).show.size, 0);
  assert.deepEqual([...pick({ cur: { ...DEFAULTS, "peek.delay": 700 } }).show], ["peek.delay"]);
  assert.deepEqual([...pick({ busy: (id) => id === "peek.delay" }).show], ["peek.delay"]);
});
test("a setting that can't be used says what to choose; the switch right above it needs no words", () => {
  const kid = opts.find((o) => o.parent && map.get(o.parent).type === "toggle" && !map.get(o.parent).parent && !o.requires && o.parentValue == null), off = { ...DEFAULTS, [kid.parent]: false };
  assert.deepEqual(P.blocked(kid, off, map), { off: true }); assert.deepEqual(P.blocked(kid, { ...off, [kid.parent]: true }, map), { off: false });
  const far = opts.find((o) => o.requires);
  assert.deepEqual(P.blocked(far, { ...DEFAULTS, [far.parent]: true, [far.requires]: false }, map), { off: true, why: { text: `Turn on ${map.get(far.requires).title}`, to: far.requires } });
  assert.match(P.blocked(map.get("streamer.p.robux"), DEFAULTS, map).why.text, /^Choose Custom in /);
  assert.match(P.blocked(map.get("look.accent"), DEFAULTS, map).why.text, /^Choose another option in /, "many choices do not fit one line");
});
test("a setting shows its own clip, else the one of what it hangs on, else none", async () => {
  globalThis.document ??= { querySelector: () => null, addEventListener() {} };
  const { clipOf } = await load("features/settings-ui/view/stage.ts");
  assert.deepEqual(["peek.enabled", "peek.outfits", "peek.delay", "theme.font"].map((id) => clipOf(map.get(id), map)), ["peek.enabled", "peek.outfits", "peek.enabled", ""]); assert.equal(clipOf(undefined, map), "");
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
