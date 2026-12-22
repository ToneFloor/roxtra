// Ported from test/unit/layout.test.mjs. One assertion changed, see "keeps unseen".
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("", { code: `export * from "./features/look/layout/model"; export * from "./features/look/layout/order";` });

// ── URL validation: must refuse script URLs and other hosts ──
for (const bad of ["javascript:alert(1)", " JavaScript:alert(1)", "java\tscript:alert(1)", "data:text/html,hi", "vbscript:x",
  "http://www.roblox.com/home", "https://roblox.com.evil.com/", "https://evilroblox.com/", "//evil.com/x", "/\\evil.com",
  "https://user@www.roblox.com/", "https://www.roblox.com:8443/", "", null, 42]) {
  assert.equal(m.safeUrl(bad), null, `should reject ${JSON.stringify(bad)}`);
}
assert.equal(m.safeUrl("https://www.roblox.com/my/avatar"), "https://www.roblox.com/my/avatar");
assert.equal(m.safeUrl("https://create.roblox.com/dashboard"), "https://create.roblox.com/dashboard");
assert.equal(m.safeUrl("https://roblox.com/"), "https://roblox.com/");
assert.equal(m.safeUrl("/trades"), "/trades");

// addLink refuses javascript:, accepts valid, keys are unique
let l = m.emptyList();
let r = m.addLink(l, "Pwn", "javascript:alert(document.cookie)");
assert.ok(r.error); assert.equal(r.list.links.length, 0);
r = m.addLink(l, "", "/trades"); assert.ok(r.error);
r = m.addLink(l, "Trades", "/trades"); assert.ok(!r.error); l = r.list;
r = m.addLink(l, "Create", "https://create.roblox.com/"); l = r.list;
assert.deepEqual(l.links.map((x) => x.key), ["custom:1", "custom:2"]);
assert.deepEqual(l.order, ["custom:1", "custom:2"]);
l = m.removeLink(l, "custom:1");
assert.deepEqual(l.order, ["custom:2"]);
assert.equal(m.addLink(l, "Again", "/x").list.links[1].key, "custom:1"); // reuses the free slot

// normalize drops javascript: links smuggled in through storage/import, and their dangling keys
const dirty = { v: 1, sidebar: { order: ["/home", "custom:9", "/home", 5], hidden: ["custom:9"],
  links: [{ key: "custom:9", label: "x", url: "javascript:alert(1)" }, { key: "custom:3", label: "ok", url: "/catalog" }, { key: "nope", label: "y", url: "/z" }] },
  home: { order: ["Continue"], links: [{ key: "custom:1", label: "a", url: "/a" }] }, junk: 1 };
const n = m.normalizeLayout(dirty);
assert.deepEqual(n.sidebar.order, ["/home"]);
assert.deepEqual(n.sidebar.hidden, []);
assert.deepEqual(n.sidebar.links, [{ key: "custom:3", label: "ok", url: "/catalog" }]);
assert.deepEqual(n.home.links, []); // home never has links
assert.deepEqual(n.topbar, m.emptyList());
assert.equal("junk" in n, false);
assert.deepEqual(m.normalizeLayout(null), m.emptyLayout());

// import / export round trip + rejects
assert.ok(m.importLayout("{nope").error);
assert.ok(m.importLayout("[]").error);
assert.ok(m.importLayout('{"v":2}').error);
const rt = m.importLayout(m.exportLayout(n));
assert.deepEqual(rt.cfg, n);
assert.equal(m.importLayout(JSON.stringify(dirty)).cfg.sidebar.links.some((x) => /javascript/i.test(x.url)), false);

// keys
assert.equal(m.keyFromHref("https://www.roblox.com/users/12345/profile"), "/users/*/profile");
assert.equal(m.keyFromHref("/charts"), "/charts");
assert.equal(m.keyFromHref("https://www.roblox.com/upgrades/robux?ctx=navpopover"), "/upgrades/robux");
assert.equal(m.keyFromHref("https://create.roblox.com/"), "create.roblox.com/");
assert.equal(m.keyFromHref("javascript:void(0)"), null);

// ── merge with live items ──
const live = ["/home", "/users/*/profile", "/my/avatar", "/trades"].map((k) => ({ key: k, label: k }));
const cfg = { order: ["/trades", "/gone", "/home", "custom:1"], hidden: ["/my/avatar", "/gone"], links: [{ key: "custom:1", label: "C", url: "/c" }, { key: "custom:2", label: "D", url: "/d" }] };
let e = m.mergeLive(cfg, live);
// saved order first (minus removed /gone), then new live items in Roblox order, then unplaced custom links
assert.deepEqual(e.map((x) => x.key), ["/trades", "/home", "custom:1", "/users/*/profile", "/my/avatar", "custom:2"]);
assert.deepEqual(e.filter((x) => x.hidden).map((x) => x.key), ["/my/avatar"]);
assert.equal(e[2].url, "/c");
// a brand new Roblox item appears at the end of the live block, not first
e = m.mergeLive({ order: ["/trades", "/home"], hidden: [], links: [] }, [{ key: "/new", label: "New" }, ...live]);
assert.deepEqual(e.map((x) => x.key), ["/trades", "/home", "/new", "/users/*/profile", "/my/avatar"]);
// default config keeps Roblox's order exactly
assert.deepEqual(m.mergeLive(m.emptyList(), live).map((x) => x.key), live.map((x) => x.key));
// CHANGED (was "fromEntries forgets removed items", plan decision 33): saving keeps unseen rows in their place and hidden.
const back = m.keepUnseen(cfg, m.mergeLive(cfg, live));
assert.equal(back.order[1], "/gone", "still behind /trades");
assert.equal(back.hidden.includes("/gone"), true);
assert.equal(cfg.links.length, 2);

// moveItem
const o = ["a", "b", "c", "d"];
assert.deepEqual(m.moveItem(o, "c", -1), ["a", "c", "b", "d"]);
assert.deepEqual(m.moveItem(o, "a", -1), ["a", "b", "c", "d"]);
assert.deepEqual(m.moveItem(o, "b", 9), ["a", "c", "d", "b"]);
assert.deepEqual(m.moveItem(o, "zz", 1), o);
assert.deepEqual(o, ["a", "b", "c", "d"]); // not mutated

// toggleHidden
let t = m.toggleHidden(m.emptyList(), "/home");
assert.deepEqual(t.hidden, ["/home"]);
assert.deepEqual(m.toggleHidden(t, "/home").hidden, []);
assert.deepEqual(m.toggleHidden(t, "/home", true).hidden, ["/home"]);

// CSS: positions + hidden, default -> empty. CHANGED: the rows are matched by their tag, not by a :has() on the link.
assert.equal(m.orderCss({ order: [], hidden: [] }, "ul", { column: true }), "");
const css = m.orderCss({ order: ["a", "b", "c"], hidden: ["c"] }, "#n ul", { column: true });
assert.match(css, /#n ul\{display:flex;flex-direction:column\}/);
assert.match(css, /#n ul>\[data-rx-key="a"\]\{order:1\}/);
assert.match(css, /#n ul>\[data-rx-key="c"\]\{order:3\}/);
assert.match(css, /#n ul>\[data-rx-key="c"\]\{display:none!important\}/);
assert.equal(m.quoted('a"b\\'), '"a\\22 b\\5c "');

// ── duplicates + mixed absolute/relative hrefs (real logged-in sidebar) ──
const keys = m.numberKeys(["/users/profile", "https://www.roblox.com/home", "https://www.roblox.com/users/profile", "https://www.roblox.com/plus", null, "/plus"].map((x) => x && m.keyFromHref(x)));
assert.deepEqual(keys, ["/users/profile", "/home", "/users/profile#2", "/plus", null, "/plus#2"]);
// merge keeps the two Plus rows distinct
assert.deepEqual(m.mergeLive({ order: ["/plus#2", "/home"], hidden: ["/plus"], links: [] }, keys.filter(Boolean).map((x) => ({ key: x, label: x })))
  .map((e) => e.key + (e.hidden ? "-" : "")), ["/plus#2", "/home", "/users/profile", "/users/profile#2", "/plus-"]);

// ── new: nothing is lost ──
// Breaks if: arranging a list before every row has loaded forgets the others (0.8.0 lost their place and showed hidden ones again).
{
  const before = { order: ["friends", "sort:continue", "sort:favorites", "sort:standoutgames"], hidden: ["sort:standoutgames"] };
  const show = (...k) => k.map((key) => ({ key, hidden: before.hidden.includes(key) }));
  assert.deepEqual(m.keepUnseen(before, show("sort:continue", "friends")), { order: ["sort:continue", "sort:favorites", "sort:standoutgames", "friends"], hidden: ["sort:standoutgames"] });
  assert.deepEqual(m.keepUnseen(before, show("friends", "new")), { order: ["friends", "sort:continue", "sort:favorites", "sort:standoutgames", "new"], hidden: ["sort:standoutgames"] });
  assert.deepEqual(m.keepUnseen({ order: ["x", "a"], hidden: [] }, show("a")).order, ["x", "a"], "an unseen first row stays first");
  assert.deepEqual(m.keepUnseen({ order: [], hidden: ["h"] }, show("a")), { order: ["a"], hidden: ["h"] }, "hidden without a place");
  assert.deepEqual(m.keepUnseen(before, before.order.map((key) => ({ key, hidden: false }))).hidden, [], "shown again when its box is ticked");
  // any order of loading: no key is ever lost or doubled
  for (let i = 0; i < 300; i++) {
    const some = before.order.filter(() => Math.random() < 0.5).sort(() => Math.random() - 0.5), r = m.keepUnseen(before, show(...some));
    assert.deepEqual([...r.order].sort(), [...before.order].sort());
    assert.deepEqual(r.order.filter((k) => some.includes(k)), some, "the listed ones keep the order the user gave them");
    assert.deepEqual(r.hidden, ["sort:standoutgames"]);
  }
}
// Breaks if: a layout stored by 0.8.0 reads differently.
{
  const stored = { v: 1, sidebar: { order: ["/home", "/users/profile#2", "custom:1", "/plus#2", "blog.roblox.com/"], hidden: ["/plus#2"], links: [{ key: "custom:1", label: "Trades", url: "/trades" }] },
    topbar: { order: ["/charts"], hidden: ["/catalog"], links: [] }, home: { order: ["friends", "sort:continue", "text:recommended for you#2", "event"], hidden: ["text:recommended for you#2"], links: [] } };
  assert.deepEqual(m.normalizeLayout(stored), stored);
  assert.deepEqual(m.importLayout(m.exportLayout(stored)).cfg, stored);
}
assert.ok(m.importLayout("x".repeat(300_000)).error, "a huge file is refused before it is read");
assert.equal(m.tooLong({ order: Array.from({ length: 201 }, (_, i) => "k" + i), hidden: [] }), true);
console.log("layout: all assertions passed");
