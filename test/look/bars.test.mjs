// The left menu's modes, game list looks, voice suspension and age group. The Home helpers belong to home-friends.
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
assert.deepEqual([b.LARGE, b.FULL_W], [1141, 289], "Roblox's own numbers"); assert.ok(b.TINY_W >= 40 && b.TINY_W < b.FULL_W / 2, "room for a 40 px icon, and much smaller than the whole menu");
/** Whether the menu keeps `w` px of the page free somewhere in this CSS. */
const keeps = (css, w) => new RegExp(`--left-nav-reserved-width:\\s*${w}(?:px)?\\s*!important`).test(css);
/** What is left of the CSS without its media blocks: what counts at every width. */
const always = (css) => css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
assert.ok(keeps(tiny, b.TINY_W) && !keeps(always(tiny), b.TINY_W), "tiny gives the page back the width, but not where the menu is a drawer");
assert.match(tiny, /span:nth-of-type\(2\)[^{]*\{[^}]*display:none!important/, "labels hidden");
const closed = b.sidebarCss({ ...off, toggle: true, hidden: true });
assert.match(closed, /\.left-nav\{[^}]*visibility:hidden!important/, "closed menu is out of sight and out of the Tab order");
assert.ok(!/visibility:hidden/.test(always(closed)), "but Roblox's drawer in a narrow window still opens");
assert.ok(keeps(closed, 0), "closed menu reserves nothing");
assert.match(closed, /menu-button\{[^}]*display:(?!none)/, "menu button shown on wide windows while it toggles");
assert.ok(!/visibility:hidden/.test(b.sidebarCss({ ...off, hidden: true })), "Sidebar closed does nothing without the toggle switch");
const pinned = b.sidebarCss({ ...off, pinned: true });
assert.match(pinned, /\.left-nav\{[^}]*visibility:visible!important/, "pinned: open as a column below 1141px");
assert.ok(keeps(pinned, b.FULL_W));
assert.match(pinned, /menu-button\{[^}]*display:none!important/, "pinned without the toggle: nothing for the menu button to open");
const both = b.sidebarCss({ ...off, pinned: true, tiny: true }); assert.ok(keeps(both, b.TINY_W) && !keeps(both, b.FULL_W), "pinned + tiny reserves the tiny width");
assert.match(b.sidebarCss({ ...off, pinned: true, toggle: true, hidden: true }), /visibility:hidden!important/, "pinned: the button closes it at every width");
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
assert.equal(b.menuShown({ ...tog, hidden: true }, 900), null, "also while ours is closed on wide windows");
assert.equal(b.menuShown({ ...tog, hidden: true, pinned: true }, 900), false);

// ── game lists ──
assert.equal(b.listCss({ size: "", lock: false }), "");
assert.equal(b.listCss({ size: "standard", lock: false }), "", "standard = Roblox's size");
assert.ok(b.CARD_ZOOM.compact > 0.5 && b.CARD_ZOOM.compact < 1 && b.CARD_ZOOM.large > 1 && b.CARD_ZOOM.large < 1.5);
for (const size of ["compact", "large"]) assert.equal(Number(/\[data-rx-gl\]\{[^}]*zoom:\s*([\d.]+)/.exec(b.listCss({ size, lock: false }))?.[1]), b.CARD_ZOOM[size], size);
assert.match(b.listCss({ size: "", lock: true }), /\[data-rx-lock\]\{[^}]*overflow-x:hidden!important/);
assert.ok(!b.listCss({ size: "large", lock: true }).includes(":has("));

// ── voice ban: the forms Roblox's end date can have ──
const now = Date.UTC(2026, 11, 19, 12);
assert.equal(b.bannedUntilMs(null), null);
assert.equal(b.bannedUntilMs(1_800_000_000), 1_800_000_000_000, "seconds");
assert.equal(b.bannedUntilMs(1_800_000_000_000), 1_800_000_000_000, "ms");
assert.equal(b.bannedUntilMs("2027-01-02T00:00:00Z"), Date.UTC(2027, 0, 2));
assert.equal(b.bannedUntilMs("soon"), null);
for (const x of ["soon 5", "Case 12", "0001-01-01T00:00:00Z", 0, -5, NaN, Infinity, {}, { Seconds: "" }]) assert.equal(b.bannedUntilMs(x), null, `no date made up from ${JSON.stringify(x)}`);
assert.equal(b.bannedUntilMs({ seconds: "1800000000" }), 1_800_000_000_000, "seconds as text");
assert.equal(b.bannedUntilMs({ Seconds: 1_800_000_000 }), 1_800_000_000_000, "protobuf-style object");
assert.equal(b.bannedUntilMs({ seconds: "x" }), null);
assert.equal(b.voiceBan({ isBanned: false, bannedUntil: null }, now), null);
assert.equal(b.voiceBan(null, now), null);
assert.equal(b.voiceBan({ isBanned: "true" }, now), null, "only a real true");
assert.deepEqual(b.voiceBan({ isBanned: true, bannedUntil: null }, now), { endsAt: null });
assert.equal(b.voiceBan({ isBanned: true, bannedUntil: (now - 1000) / 1000 }, now), null, "ended: nothing shown");
const ban = b.voiceBan({ isBanned: true, bannedUntil: "2026-12-25T10:00:00Z" }, now);
assert.equal(ban.endsAt, Date.UTC(2026, 11, 25, 10));
assert.match(b.voiceBanText(ban, "en-US"), /Dec 2[45], 2026/);
assert.match(b.voiceBanText({ endsAt: Date.UTC(2027, 2, 3, 12) }, "en-US"), /2027/);
const open = b.voiceBanText({ endsAt: null }), openTitle = b.voiceBanTitle({ endsAt: null });
assert.ok(open && openTitle && openTitle !== b.voiceBanTitle(ban, "en-US")); assert.ok(!/\d|null|Invalid/.test(open + openTitle), "no end known: no date made up");
assert.match(b.voiceBanTitle(ban, "en-US"), /2026.*\d:\d\d/, "the title also has the time");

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
