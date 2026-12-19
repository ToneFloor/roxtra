// Sidebar modes, top-bar extras and game-list options (src/shared/bars.ts) + the Home extras helpers (src/shared/homePlus.ts):
// pure logic only (CSS text, parsers, ranks). The DOM side is test/e2e-bars.mjs.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const b = await load("src/shared/bars.ts");
const hp = await load("src/shared/homePlus.ts");

// ── sidebar CSS ──
const off = { tiny: false, toggle: false, hidden: false, pinned: false, hidePlus: false };
assert.equal(b.sidebarCss(off), "", "all off: Roblox untouched");
const tiny = b.sidebarCss({ ...off, tiny: true });
assert.match(tiny, /--left-nav-reserved-width:73px!important/, "tiny gives the page back the width at >= 1141px");
assert.match(tiny, /@media \(min-width:1141px\)/);
assert.match(tiny, /span:nth-of-type\(2\)[^{]*\{display:none!important\}/, "labels hidden");
const closed = b.sidebarCss({ ...off, toggle: true, hidden: true });
assert.match(closed, /\.left-nav\{visibility:hidden!important;transform:translateX\(-100%\)!important\}/, "closed menu slides out");
assert.match(closed, /--left-nav-reserved-width:0px!important/, "closed menu reserves nothing");
assert.match(closed, /menu-button\{display:inline-block!important\}/, "menu button shown on wide windows while it toggles");
assert.ok(!/visibility:hidden/.test(b.sidebarCss({ ...off, hidden: true })), "Sidebar closed does nothing without the toggle switch (RoGold: only with Enable Sidebar Toggle)");
const pinned = b.sidebarCss({ ...off, pinned: true });
assert.match(pinned, /@media \(max-width:1140px\)\{[^}]*\.left-nav\{visibility:visible!important;transform:none!important\}/, "pinned: open as a column below 1141px");
assert.match(pinned, /--left-nav-reserved-width:289px!important/);
assert.match(pinned, /menu-button\{display:none!important\}/, "pinned without the toggle: nothing for the menu button to open");
assert.match(b.sidebarCss({ ...off, pinned: true, tiny: true }), /max-width:1140px\)\{[^@]*--left-nav-reserved-width:73px/, "pinned + tiny reserves the tiny width");
assert.ok(!/visibility:visible/.test(b.sidebarCss({ ...off, pinned: true, toggle: true, hidden: true })), "closed wins over pinned");
const plus = b.sidebarCss({ ...off, hidePlus: true });
assert.match(plus, /a\[href\$="\/plus"\]/);
for (const css of [tiny, closed, pinned, plus]) assert.ok(!css.includes(":has("), "no :has() in the sidebar CSS");

// ── who owns the menu button ──
const tog = { ...off, toggle: true };
assert.equal(b.ownsMenuButton(off, 1400), false, "toggle off: always Roblox's");
assert.equal(b.ownsMenuButton(tog, 1400), true, "wide window: ours");
assert.equal(b.ownsMenuButton(tog, 900), false, "narrow window: Roblox's own drawer");
assert.equal(b.ownsMenuButton({ ...tog, pinned: true }, 900), true, "pinned: ours at every width");
assert.equal(b.menuShown({ ...tog, hidden: true }, 1400), false);
assert.equal(b.menuShown(tog, 1400), true);
assert.equal(b.menuShown(tog, 900), null, "drawer: Roblox decides");

// ── game lists ──
assert.equal(b.listCss({ size: "", lock: false }), "");
assert.equal(b.listCss({ size: "standard", lock: false }), "", "standard = Roblox's size");
assert.match(b.listCss({ size: "compact", lock: false }), /\[data-rx-gl\]\{zoom:0\.82\}/);
assert.match(b.listCss({ size: "large", lock: false }), /zoom:1\.18/);
assert.match(b.listCss({ size: "", lock: true }), /\[data-rx-lock\]\{overflow-x:hidden!important/);
assert.ok(!b.listCss({ size: "large", lock: true }).includes(":has("));

// ── voice ban (RoGold Cct shapes) ──
const now = Date.UTC(2026, 11, 19, 12);
assert.equal(b.bannedUntilMs(null), null);
assert.equal(b.bannedUntilMs(1_800_000_000), 1_800_000_000_000, "seconds");
assert.equal(b.bannedUntilMs(1_800_000_000_000), 1_800_000_000_000, "ms");
assert.equal(b.bannedUntilMs("2027-01-02T00:00:00Z"), Date.UTC(2027, 0, 2));
assert.equal(b.bannedUntilMs("soon"), null);
assert.equal(b.bannedUntilMs({ Seconds: 1_800_000_000 }), 1_800_000_000_000, "protobuf-style object");
assert.equal(b.bannedUntilMs({ seconds: "x" }), null);
assert.equal(b.voiceBan({ isBanned: false, bannedUntil: null }, now), null);
assert.equal(b.voiceBan(null, now), null);
assert.equal(b.voiceBan({ isBanned: "true" }, now), null, "only a real true");
assert.deepEqual(b.voiceBan({ isBanned: true, bannedUntil: null }, now), { endsAt: null });
assert.equal(b.voiceBan({ isBanned: true, bannedUntil: (now - 1000) / 1000 }, now), null, "ended: nothing shown");
const ban = b.voiceBan({ isBanned: true, bannedUntil: "2026-12-25T10:00:00Z" }, now);
assert.equal(ban.endsAt, Date.UTC(2026, 11, 25, 10));
assert.match(b.voiceBanText(ban, now, "en-US"), /^Voice banned until Dec 2[45]$/);
assert.match(b.voiceBanText({ endsAt: Date.UTC(2027, 2, 3, 12) }, now, "en-US"), /2027/, "another year: year shown");
assert.equal(b.voiceBanText({ endsAt: null }, now), "Voice banned");
assert.match(b.voiceBanTitle({ endsAt: null }), /has not said/);

// ── age group ──
assert.equal(b.ageLabel({ ageBracket: 0 }), "13+");
assert.equal(b.ageLabel({ ageBracket: 1 }), "<13");
assert.equal(b.ageLabel({ ageBracket: 2 }), null);
assert.equal(b.ageLabel({}), null);
assert.equal(b.ageLabel(null), null);

// ── Home extras ──
const dev = hp.normalizeDevGames([
  { id: 5, name: "Old", rootPlace: { id: 50 }, placeVisits: 1200, updated: "2025-01-01T00:00:00Z" },
  { id: 6, name: " New ", rootPlace: { id: 60 }, placeVisits: 3, updated: "2026-12-01T00:00:00Z" },
  { id: 6, name: "Dup" }, { id: -1, name: "Bad" }, { id: 7, name: "" }, null,
]);
assert.deepEqual(dev.map((g) => [g.universeId, g.placeId, g.name]), [[6, 60, "New"], [5, 50, "Old"]], "newest first, bad and duplicate rows dropped");
assert.equal(hp.normalizeDevGames("nope").length, 0);
assert.equal(hp.compact(999), "999");
assert.equal(hp.compact(1200), "1.2K");
assert.equal(hp.compact(2_000_000), "2M");
assert.equal(hp.studioUrl(60, 6), "roblox-studio:1+launchmode:edit+task:EditPlace+placeId:60+universeId:6");
assert.equal(hp.studioUrl(60), "roblox-studio:1+launchmode:edit+task:EditPlace+placeId:60");
assert.equal(hp.studioUrl(0, 6), null, "no place: no button");
assert.equal(hp.studioUrl("60+task:x"), null, "only a number goes into the protocol link");

assert.equal(hp.friendRank("", "ingame"), 0, "Roblox's order: no rank");
assert.equal(hp.friendRank("bogus,order", "ingame"), 0, "unknown order: no rank");
assert.equal(hp.friendRank("studio,game,online,offline", "studio"), 1);
assert.equal(hp.friendRank("studio,game,online,offline", "ingame"), 2);
assert.equal(hp.friendRank("game,online,studio,offline", "online"), 2);
assert.equal(hp.friendRank("online,game,studio,offline", "offline"), 4);
assert.equal(hp.friendRank("online,game,studio,offline", undefined), 5, "no presence yet: after everyone");
for (const o of hp.FRIEND_ORDERS) assert.deepEqual(o.split(",").sort(), ["game", "offline", "online", "studio"], o);

assert.equal(hp.homeWidth(""), null);
assert.equal(hp.homeWidth("wide"), "1600px");
assert.equal(hp.homeWidth("fill"), "none");
assert.equal(hp.homeWidth("1;color:red"), null, "only the listed values reach the CSS");
assert.equal(hp.wheelIsVertical(0, 10), true);
assert.equal(hp.wheelIsVertical(10, 2), false);

// the settings exist, default off (the Home card and its button default on, like RoGold), and the select values match the code
const reg = await load("src/shared/settings.ts");
const opt = (id) => reg.OPTIONS.find((o) => o.id === id);
for (const id of ["bar.sidebarTiny", "bar.sidebarToggle", "bar.sidebarHidden", "bar.sidebarPinned", "bar.hidePlus", "bar.ageGroup", "bar.voiceBan", "list.lockScroll", "home.pinnedRow", "home.friendsWheel", "home.hideTitle"])
  assert.equal(opt(id)?.default, false, id);
for (const id of ["list.cardSize", "home.friendsOrder", "home.width"]) assert.equal(opt(id)?.default, "", id + " (an empty default keeps core's lazy gate closed)");
assert.equal(opt("home.develop")?.default, true);
assert.equal(opt("home.quickEdit")?.parent, "home.develop");
assert.deepEqual(opt("home.friendsOrder").choices.map((c) => c.value).filter(Boolean), hp.FRIEND_ORDERS);
assert.deepEqual(opt("list.cardSize").choices.map((c) => c.value).filter(Boolean).sort(), Object.keys(b.CARD_ZOOM).sort());
assert.deepEqual(opt("home.width").choices.map((c) => c.value).filter(Boolean).every((v) => hp.homeWidth(v)), true);
// core's gate (global.ts) imports content/bars.js when ANY bar.* / list.* value is truthy: every one must default to off
for (const o of reg.OPTIONS) if (/^(bar|list)\./.test(o.id)) assert.ok(!o.default, o.id + " must default off (core would load bars.js on every page)");
console.log("bars: ok");
