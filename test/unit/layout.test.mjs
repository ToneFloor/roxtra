import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/layout.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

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
// fromEntries forgets removed items
const back = m.fromEntries(m.mergeLive(cfg, live), cfg.links);
assert.equal(back.order.includes("/gone"), false);
assert.equal(back.hidden.includes("/gone"), false);
assert.equal(back.links.length, 2);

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

// CSS: positions + hidden, default -> empty
assert.equal(m.regionCss("ul", [], true), "");
const css = m.regionCss("#n ul", [{ sel: "#n li.a", hidden: false }, { sel: null, hidden: false }, { sel: "#n li.c", hidden: true }], true);
assert.match(css, /#n ul\{display:flex!important;flex-direction:column\}/);
assert.match(css, /#n li\.a\{order:1\}/);
assert.match(css, /#n li\.c\{order:3;display:none!important\}/);
assert.equal(m.cssStr('a"b\\'), '"a\\22 b\\5c "');

// ── duplicates + mixed absolute/relative hrefs (real logged-in sidebar) ──
const k = m.keyLinks(["/users/profile", "https://www.roblox.com/home", "https://www.roblox.com/users/profile", "https://www.roblox.com/plus", null, "/plus"]);
assert.deepEqual(k.map((x) => x && x.key), ["/users/profile", "/home", "/users/profile#2", "/plus", null, "/plus#2"]);
assert.deepEqual(k[3].hrefs, ["https://www.roblox.com/plus", "/plus"]); // both forms, so CSS matches either
assert.equal(k[5].nth, 2);
const s = m.linkItemSel("nav > ul", k[5]);
assert.equal(s, 'nav > ul > li:nth-child(2 of :has(> a:is([href="https://www.roblox.com/plus"],[href="/plus"])))');
// merge keeps the two Plus rows distinct
assert.deepEqual(m.mergeLive({ order: ["/plus#2", "/home"], hidden: ["/plus"], links: [] }, k.filter(Boolean).map((x) => ({ key: x.key, label: x.key })))
  .map((e) => e.key + (e.hidden ? "-" : "")), ["/plus#2", "/home", "/users/profile", "/users/profile#2", "/plus-"]);

console.log("layout: all assertions passed");
