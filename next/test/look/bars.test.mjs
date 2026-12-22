// Ported from test/unit/bars.test.mjs, assertions unchanged. Its Home helpers (homePlus.ts) belong to home-friends.
// "Hide Roblox Plus" moved from the sidebar's CSS to the look sheet, so `plus` reads that one.
import assert from "node:assert/strict";
import { fakeChrome, load } from "../kit.mjs";
const b = await load("", { code: `export * from "./features/look/nav/sidebar"; export * from "./features/look/nav/facts"; export * from "./features/look/lists/lists"; export * from "./features/look/appearance"; export { default as OPTIONS } from "./features/look/settings"; export { defaultOf, settingsReady } from "./core/settings/store";` });
fakeChrome(); await b.settingsReady(); // the dates follow the "Date format" setting
/** ctx.get with defaults, and `patch` on top. */
const get = (patch = {}) => (id) => id in patch ? patch[id] : b.defaultOf(id);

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
const plus = b.lookCss(get({ "bar.hidePlus": true }));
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
assert.match(b.voiceBanText(ban, "en-US"), /^Voice banned until Dec 2[45], 2026$/);
assert.match(b.voiceBanText({ endsAt: Date.UTC(2027, 2, 3, 12) }, "en-US"), /2027/);
assert.equal(b.voiceBanText({ endsAt: null }), "Voice banned");
assert.match(b.voiceBanTitle({ endsAt: null }), /has not said/);

// ── age group ──
assert.equal(b.ageLabel({ ageBracket: 0 }), "13+");
assert.equal(b.ageLabel({ ageBracket: 1 }), "<13");
assert.equal(b.ageLabel({ ageBracket: 2 }), null);
assert.equal(b.ageLabel({}), null);
assert.equal(b.ageLabel(null), null);

// ── the settings ──
const opt = (id) => b.OPTIONS.find((o) => o.id === id);
for (const id of ["bar.sidebarTiny", "bar.sidebarToggle", "bar.sidebarHidden", "bar.sidebarPinned", "bar.hidePlus", "bar.ageGroup", "bar.voiceBan", "list.lockScroll"]) assert.equal(opt(id)?.default, false, id);
assert.equal(opt("list.cardSize")?.default, "");
assert.deepEqual(opt("list.cardSize").choices.map((c) => c.value).filter(Boolean).sort(), Object.keys(b.CARD_ZOOM).sort());
for (const o of b.OPTIONS) if (/^(bar|list)\./.test(o.id)) assert.ok(!o.default, o.id + " must default off");
console.log("bars: ok");
