// Ported from test/unit/streamer.test.mjs, assertions unchanged but one (marked "changed").
import assert from "node:assert/strict";
import { fakeChrome, fakePage, load } from "../kit.mjs";
const m0 = await load("", { code: `export * from "./features/look/streamer/parts"; export * from "./features/look/streamer/css"; export { default as ALL } from "./features/look/settings"; export { hides } from "./core/privacy";` });
// The old names the assertions use. Labels and entries live in settings.ts now.
const get = (s) => (k) => s[k] ?? (k === "streamer.preset" ? "off" : false); // like the core: a missing setting is its default
const m = { ...m0, enabledParts: (s) => m0.hiddenParts(get(s)), streamerCss: (s) => m0.maskCss(get(s)), PART_IDS: m0.PARTS, partKey: (id) => `streamer.p.${id}`,
  streamerOptions: () => m0.ALL.filter((o) => o.id.startsWith("streamer.")) };
m.PART_META = m.streamerOptions().filter((o) => o.id.startsWith("streamer.p.")).map((o) => ({ id: o.id.slice(11), label: o.label }));
m.PARTS = m0.PARTS.map((id) => ({ id }));

// Independent table (not derived from PARTS): one marker selector per part that MUST appear when the part is on.
const MARK = {
  robux: "#navigation-robux-container", ownName: "#navigation-account-switcher-container", friends: ".friends-carousel-tile",
  chat: "#chat-container > *", groups: ".profile-header-details-community-name", amounts: "#transactions-web-app table",
  trades: ".trade-list-detail-offer", servers: ".server-id-text", personal: "#account-field-phone", roxtra: "#rx-spend > :not(.rx-pill)",
};
const ids = Object.keys(MARK);
assert.deepEqual(m.PART_META.map((p) => p.id), m.PARTS.map((p) => p.id), "labels and selectors must list the same parts in the same order");
assert.deepEqual([...m.PART_IDS].sort(), [...ids].sort(), "part list changed: update the marker table");

const S = (o) => ({ "streamer.preset": "custom", ...Object.fromEntries(ids.map((id) => [m.partKey(id), false])), ...o });
const has = (css, id) => css.includes(MARK[id]);
/** The rules of a sheet, and the selectors that stand on their own in a rule's list (what is inside brackets doesn't count). */
const rules = (css) => [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, sel, look]) => ({ sel: sel.trim(), look }));
const list = (sel) => { let s = sel.replace(/^:(?:is|where)\((.*)\)$/s, "$1"); while (/\([^()]*\)/.test(s)) s = s.replace(/\([^()]*\)/g, ""); return s.split(",").map((x) => x.trim()); };
const lookOf = (part, one) => rules(m.buildPartsCss([part])).filter((r) => list(r.sel).includes(one)).map((r) => r.look).join(";");

// Off: empty CSS, so the style tag is never created
assert.equal(m.streamerCss({ "streamer.preset": "off" }), "");
assert.equal(m.streamerCss({}), "");
assert.deepEqual(m.enabledParts({ "streamer.preset": "bogus" }), m0.PARTS); // changed: 0.8.0 showed everything, the core hides everything when it can't tell
// Custom with nothing ticked is also off (no pill either)
assert.equal(m.streamerCss(S({})), "");

// Each part alone: its marker is present, every other part's marker is absent, and enabling it gives non-empty CSS
for (const id of ids) {
  const css = m.streamerCss(S({ [m.partKey(id)]: true }));
  assert.ok(has(css, id), `${id}: CSS missing when enabled`);
  for (const other of ids) if (other !== id) assert.ok(!has(css, other), `${id} on: ${other} CSS must be absent`);
}
// Disabling a part removes exactly its CSS
for (const id of ids) {
  const css = m.streamerCss(S(Object.fromEntries(ids.filter((x) => x !== id).map((x) => [m.partKey(x), true]))));
  assert.ok(!has(css, id), `${id}: CSS present although disabled`);
  for (const other of ids) if (other !== id) assert.ok(has(css, other), `${other}: CSS missing when enabled`);
}

// Presets
const streaming = m.streamerCss({ "streamer.preset": "streaming", [m.partKey("robux")]: false }); // toggles ignored outside Custom
for (const id of ids) assert.ok(has(streaming, id), `streaming must hide ${id}`);
const rec = m.streamerCss({ "streamer.preset": "recording" });
// The hover card lives under body, outside the friend and community lists.
assert.ok(rec.includes("#rx-peek[data-kind='player']") && !rec.includes("#rx-peek[data-kind='community']"));
assert.ok(streaming.includes("#rx-peek[data-kind='community']"));
assert.ok(rec.includes(".react-chat-root"), "the chat has no #chat-container on Messages and Avatar");
for (const id of ["robux", "ownName", "friends", "chat", "amounts"]) assert.ok(has(rec, id), `recording must hide ${id}`);
for (const id of ["groups", "trades", "servers", "personal", "roxtra"]) assert.ok(!has(rec, id), `recording must not hide ${id}`);
assert.deepEqual(m.enabledParts({ "streamer.preset": "recording" }), ["robux", "ownName", "friends", "chat", "amounts"]);

// Technique: blur parts get blur + no-select + no-pointer; hide parts get visibility; hover never reveals
const css = m.streamerCss({ "streamer.preset": "streaming" });
assert.match(css, /filter:blur\(\d+px\)!important/);
assert.match(css, /visibility:hidden!important/);
assert.match(css, /user-select:none!important/);
assert.match(css, /pointer-events:none!important/);
assert.ok(!/:hover/.test(m.buildPartsCss(ids)), "no :hover rule may exist in the hiding CSS");
assert.ok(!/visibility:visible|filter:none|display:block/.test(css), "nothing may un-hide");
// Robux and personal text uses visibility (blur can leak digits); names use blur
// breaks when the birthday lists are hidden only on the settings page: they can be read on stream wherever else Roblox shows them
for (const id of ["MonthDropdown", "DayDropdown", "YearDropdown"]) assert.match(lookOf("personal", `#${id}`), /visibility:\s*hidden/, id);
assert.match(lookOf("robux", "#navigation-robux-container"), /visibility:\s*hidden/);
assert.match(lookOf("friends", ".friends-carousel-tile"), /filter:\s*blur/);
// A selector the browser refuses can't switch a whole rule off (:is and :where forgive it), and braces balance
for (const id of ids) { const c = m.buildPartsCss([id]); assert.ok(c.split("{").length === c.split("}").length && rules(c).length && rules(c).every((r) => /^:(is|where)\(/.test(r.sel)), id); }
// CHANGED: the pill is its own part in the kit's stack now. It shows exactly while something is hidden (hiddenParts), which is when there is a sheet.
assert.ok(m0.hiddenParts((k) => S({})[k]).length === 0 && css.length > 0);

// Toggle logic (pill + shortcut)
assert.equal(m.togglePreset("streaming", undefined), "off");
assert.equal(m.togglePreset("custom", "streaming"), "off");
assert.equal(m.togglePreset("off", undefined), "streaming");
assert.equal(m.togglePreset("off", "recording"), "recording");
assert.equal(m.togglePreset("off", "off"), "streaming");
assert.equal(m.togglePreset("off", "junk"), "streaming");

// Settings registry entries: one preset select + one toggle per part + hotkey, all group "Privacy"
const opts = m.streamerOptions();
assert.equal(opts.length, ids.length + 2);
assert.ok(opts.every((o) => o.group === "Privacy"));
assert.equal(opts[0].id, "streamer.preset"); assert.equal(opts[0].default, "off");
assert.deepEqual(opts[0].choices.map((c) => c.value), ["off", "streaming", "recording", "custom"]);
for (const id of ids) assert.ok(opts.some((o) => o.id === m.partKey(id) && o.type === "toggle"), id);

// Sanity: the test itself can fail (a broken enabledParts that ignores the preset must be caught)
assert.throws(() => assert.ok(has(m.buildPartsCss([]), "robux"), "x"));
console.log("streamer unit tests passed");

// ── new ──
// Breaks if: a part of our own UI is not masked, or a digit shows through a blur.
for (const id of ids) {
  const css = m.streamerCss(S({ [m.partKey(id)]: true }));
  assert.match(css, new RegExp(`:root\\{--rx-mask-${id}:(blur|opacity)\\([^)]*\\)!important[;}]`), `${id}: the kit's mask switch`);
  assert.ok(css.includes(`[data-rx-private=${id}]`), `${id}: our marked elements`);
  for (const other of ids) if (other !== id) assert.ok(!css.includes(`--rx-mask-${other}:`), `${id} on: ${other} stays visible`);
}
for (const id of ["robux", "amounts", "personal"]) assert.match(m.streamerCss(S({ [m.partKey(id)]: true })), new RegExp(`--rx-mask-${id}:opacity\\(0\\)`), "digits vanish, a blur can give them away");
// `hides` and the sheet can never disagree
for (const preset of ["off", "streaming", "recording", "custom", "bogus"]) for (const id of ids) {
  const s = { ...S({ "streamer.p.trades": true }), "streamer.preset": preset };
  assert.equal(m0.hides(id, get(s)), m.streamerCss(s).includes(`--rx-mask-${id}:`), `${preset}/${id}`);
}
// Every mask(el, "part") in every area names a real part. Breaks if: a misspelled part is never hidden while streaming.
{
  const fs = await import("node:fs"), path = await import("node:path"), dir = path.resolve("src/features"), bad = [];
  /** What stands between this bracket and its own closing one; brackets inside texts don't count. */
  const call = (text, from) => { let deep = 1; for (const x of text.slice(from).matchAll(/"(?:[^"\\\n]|\\.)*"|[()]/g)) { if (x[0] === "(") deep++; else if (x[0] === ")" && !--deep) return text.slice(from, from + x.index); } return ""; };
  assert.equal(call('mask(h("b", null, "a)"), "robux"), "x")', 5), 'h("b", null, "a)"), "robux"');
  for (const f of fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".ts"))) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    const names = [...text.matchAll(/data-rx-private"?\s*[:=,]\s*"([\w-]+)"/g)].map((x) => x[1]);
    for (const x of text.matchAll(/\bmask\(/g)) names.push(...(/,\s*"([\w-]+)"\s*$/.exec(call(text, x.index + x[0].length))?.slice(1) ?? []));
    for (const n of names) if (!ids.includes(n)) bad.push(`${f}: "${n}"`);
  }
  assert.deepEqual(bad, [], "unknown streamer mode parts");
}

// Breaks if: a frame that asks for a confirm is blurred from outside (the kit then refuses the press), or our own pages show what is hidden.
assert.ok(!/iframe/.test(m0.maskCss(get({ "streamer.preset": "streaming" }))));
{
  const page = fakePage("chrome-extension://x/options/accounts.html"), c = fakeChrome({ local: { "roxtra.settings": { "streamer.preset": "recording" } } });
  const own = await load("", { code: `export { maskOwnPage } from "./features/look/public"; export { settingsReady } from "./core/settings/store";` });
  await own.settingsReady(); own.maskOwnPage();
  const css = () => document.head.children.at(-1).textContent;
  assert.match(css(), /--rx-mask-ownName:blur/); assert.ok(!css().includes("--rx-mask-trades"));
  await c.storage.local.set({ "roxtra.settings": {} }); await page.calm(); assert.equal(css(), "", "follows the setting");
}
