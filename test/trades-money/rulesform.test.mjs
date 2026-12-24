// The rules where a fault would cost an item or a trade, and the form that saves them, with a made-up kit. Each test names what breaks it.
import test from "node:test";
import assert from "node:assert/strict";
import { fakePage, later, load } from "../kit.mjs";
const T = "features/trades-money/trades/", m = await load(`${T}rules.ts`);

const side = (id, rap, robux = 0) => ({ user: { id, name: id === 20 ? "bob" : "me" }, bundles: [], robux, userAssets: [{ id: `c${id}`, assetId: id, name: "Thing", recentAveragePrice: rap }] });
const judge = (give, get, rules, change = () => {}) => { const t = { id: 1, offers: [side(10, give), side(20, get)] }; change(t); return m.evaluateTrade(t, 10, m.normalizeRules(rules)); };

test("one damaged log entry is dropped, the rest stays (breaks if every later entry and the tab fail over it)", () => {
  const good = { at: "no date", tradeId: 3, userId: null, userName: "", mode: "dry-run", outcome: "new-word", reasons: [] };
  const { audit } = m.parseAutomation({ audit: [null, 5, "x", { tradeId: 1 }, { tradeId: "2", reasons: [] }, { tradeId: 2, reasons: "r" }, good] });
  assert.deepEqual(audit, [good]);
  assert.equal(m.addAudit(audit, [{ ...good, outcome: "would-decline" }]).length, 2);
});
test("exactly the limit is fine, whatever the computer makes of 7% (breaks if 7.000000000000001 counts as more)", () => {
  assert.equal(judge(1000, 930, { maxLossPct: 7 }).decline, false); assert.equal(judge(1000, 930, { minGainPct: -7 }).decline, false);
  assert.equal(judge(1000, 929, { maxLossPct: 7 }).decline, true); assert.equal(judge(1000, 929, { minGainPct: -7 }).decline, true);
});
test("a result close to the limit doesn't read the same as it", () => {
  assert.match(judge(10000, 9496, { maxLossPct: 5 }).reasons[0], /5\.04%.* 5% /);
  assert.match(judge(10000, 9996, { minGainPct: 0 }).reasons[0], /-0\.04%.* 0%$/);
  assert.match(judge(10000, 9278, { maxLossPct: 7.21 }).reasons[0], /7\.22%.* 7\.21% /); // 7.2 would seem to keep the limit
  assert.match(judge(1000, 899, { maxLossRobux: 100.5 }).reasons[0], /R\$ 101 .*R\$ 100\.5/);
});
test("a limit reads as it was set (breaks if the question before a decline names a rounded one)", () => {
  assert.match(judge(1000, 900, { maxLossPct: 7.25 }).reasons[0], /10\.0%.* 7\.25% /); assert.match(judge(1000, 990, { maxLossPct: 0.04 }).reasons[0], /1\.0%.* 0\.04% /);
  assert.match(judge(1000, 900, { minGainPct: -7.25 }).reasons[0], /-10\.0%.* -7\.25%$/); assert.match(judge(1000, 990, { maxLossRobux: 1e-7 }).reasons[0], /R\$ 0\.0000001$/);
});
test("only spaces, true and lists are no number (breaks if they become the limit 0)", () => {
  for (const v of ["  ", true, false, [], [5], {}]) { const r = m.normalizeRules({ minGainPct: v, maxLossPct: v, minRap: v, maxRobuxDemanded: v }); assert.equal(m.hasAnyRule(r), false, JSON.stringify(v)); }
});
test("cleaning twice changes nothing (breaks if the log thinks another tab changed the rules, and stays empty)", () => {
  const once = m.normalizeRules({ whitelist: "@@Bob, @ 12, bob alice", minRap: "1e3", blockedUserIds: "7 7" });
  assert.equal(JSON.stringify(m.normalizeRules(JSON.parse(JSON.stringify(once)))), JSON.stringify(once));
  assert.equal(JSON.stringify(m.mergeRules(once, once, once)), JSON.stringify(once));
});
test("somebody without a name, and an item named like the word the log looks for", () => {
  assert.match(judge(1, 1, { blockedUserIds: [20] }, (t) => { t.offers[1].user.name = ""; }).reasons[0], /^user 20 /);
  const t = { id: 1, offers: [side(10, 1000, null), side(20, 500)] }; t.offers[1].userAssets[0].name = "Projected Robux";
  const d = m.evaluateTrade(t, 10, m.normalizeRules({ maxRobuxDemanded: 5 }), { projected: () => true }); assert.deepEqual(m.skippedAudit(d).reasons, []);
});

// ── the form ──
const el = `import { h } from "./core/dom"; const handle = (el, more) => ({ el, set(p) { Object.assign(el, p); }, ...more });`;
const stub = {
  "core/format": `export const ago = () => "now", dateTime = String, number = String, robux = String, short = String, many = (n, one, more) => n + " " + (n === 1 ? one : more);`,
  "ui": `${el} export const enter = async () => true, exit = async (e) => { e.remove(); return true; }; export const button = (o) => { const b = handle(h("button")); globalThis.press[o.label] = o.onPress; return b; };`,
  "ui/flow.shared": `${el} export const badge = (t) => h("span", null, t); export const segments = () => handle(h("div"));`,
  "ui/forms.shared": `${el} export const checkbox = () => handle(h("div"));
    export const textField = (o) => { const input = h("input"); input.value = o.value; input.focus = () => {}; return { el: h("div", null, input), input, set(p) { if (p.value !== undefined) input.value = p.value; if (p.error !== undefined) input.error = p.error; } }; };`,
  "ui/window.shared": `export const confirm = async () => true;`,
  [`${T}automation.shared`]: `export const { automation, saveRules, clearLog } = globalThis.auto;`,
  [`${T}store.shared`]: `export const onTrades = (_, run) => { globalThis.redraw = run; }, signed = String;`,
};
async function open(rules, audit = []) {
  const page = fakePage(), El = globalThis.HTMLElement.prototype, data = new WeakMap();
  Object.defineProperty(El, "dataset", { configurable: true, get() { if (!data.has(this)) data.set(this, {}); return data.get(this); } });
  El.replaceChildren = function (...kids) { this.textContent = ""; this.append(...kids); };
  El.insertBefore = function (kid, at) { if (at) at.insertAdjacentElement("beforebegin", kid); else this.append(kid); };
  const a = { now: { rules: m.normalizeRules(rules), audit, evaluated: [] }, error: "" }, sent = [];
  let done = () => {};
  globalThis.press = {};
  globalThis.auto = { automation: a, clearLog: async () => {}, saveRules: (form, was) => { sent.push({ form, was }); return new Promise((ok, no) => {
    done = (fails) => { if (fails) return no(new Error("no")); a.now = { ...a.now, rules: m.mergeRules(a.now.rules, m.normalizeRules(was), m.normalizeRules(form)) }; ok(); }; }); } };
  const { rulesView } = await load("", { code: `export { rulesView } from "./${T}rulesView.ts";`, stub }), view = rulesView({ signal: new AbortController().signal, get: () => true }, () => false);
  page.body.append(view);
  const walk = (e, ok) => (ok(e) ? e : [...e.children ?? []].reduce((r, c) => r ?? walk(c, ok), null)), attr = (e, k) => e.getAttribute?.(k);
  return { a, sent, field: (n) => walk(view, (e) => e.dataset?.rule === n), says: () => walk(view, (e) => attr(e, "role") === "status").textContent, save: () => globalThis.press["Save rules"](), finish: async (fails) => { done(fails); await later(5); }, redraw: () => globalThis.redraw(), log: () => view.querySelectorAll("[data-audit]") };
}
test("the log: newest first, a new entry on top leaves the others alone, strange words are shown as they are", async () => {
  const e = (tradeId, more) => ({ at: new Date().toISOString(), tradeId, userId: 20, userName: "bob", mode: "dry-run", outcome: "would-decline", reasons: ["r"], ...more });
  const f = await open({}, [e(2), e(1, { userId: null, userName: "", outcome: "odd", at: "?" })]), [two, one] = f.log();
  assert.match(two.textContent, /Would decline \(dry run\).*From bob #2/); assert.match(one.textContent, /^odd.*unknown user #1/);
  f.a.now = { ...f.a.now, audit: structuredClone([e(3), ...f.a.now.audit]) }; f.redraw();
  const now = f.log(); assert.deepEqual(now.map((x) => x.getAttribute("data-audit")), ["3", "2", "1"]); assert.ok(now[1] === two && now[2] === one);
  const back = (x) => Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))); // Chrome's storage sorts the fields
  f.a.now = { ...f.a.now, audit: f.a.now.audit.map(back) }; f.redraw(); assert.ok(f.log().every((x, i) => x === now[i]), "same entries, same rows");
  f.a.now = { ...f.a.now, audit: [] }; f.redraw(); await later(5); assert.equal(f.log().length, 0);
});
test("another tab protects an item while this form is being changed: neither gets lost", async () => {
  const f = await open({ protectedAssetIds: [1, 2], maxLossPct: 5 }), items = f.field("protectedAssetIds");
  items.value = "1, 2, 4"; f.a.now = { ...f.a.now, rules: m.normalizeRules({ protectedAssetIds: [1, 2, 3], maxLossPct: 8 }) }; f.redraw();
  assert.deepEqual([items.value, f.field("maxLossPct").value], ["1, 2, 4", "8"], "typed text stays, the untouched field follows");
  f.save(); await f.finish();
  assert.deepEqual([f.a.now.rules.protectedAssetIds, f.a.now.rules.maxLossPct], [[1, 2, 3, 4], 8]); assert.equal(items.value, "1, 2, 3, 4"); assert.match(f.says(), /^Saved/);
});
test("typed during a save: it stays, is not called saved, and taking an item out again counts", async () => {
  const f = await open({ protectedAssetIds: [1] }), items = f.field("protectedAssetIds");
  items.value = "1, 2"; f.save(); f.save(); items.value = "1"; f.a.now = { ...f.a.now, rules: m.normalizeRules({ protectedAssetIds: [1, 5] }) }; f.redraw(); await f.finish();
  assert.equal(f.sent.length, 1, "a second press does nothing"); assert.equal(items.value, "1"); assert.match(f.says(), /not saved yet/);
  f.save(); await f.finish(); assert.deepEqual(f.a.now.rules.protectedAssetIds, [1, 5], "2 is out again, and what another tab added meanwhile stays");
});
test("a wrong field or a failed save changes nothing and loses nothing", async () => {
  const f = await open({ protectedAssetIds: [1] }), items = f.field("protectedAssetIds");
  for (const v of ["1, x", "1, 0", "7.5"]) { items.value = v; f.save(); assert.equal(f.sent.length, 0, v); assert.ok(items.error, v); }
  items.value = "1, 5"; f.save(); await f.finish(true); assert.equal(items.value, "1, 5"); assert.match(f.says(), /old rules still hold/);
  f.field("whitelist").value = "bob alice"; f.save(); assert.equal(f.sent.length, 2, "said, not refused"); assert.match(f.field("whitelist").error, /space/); await f.finish();
  for (const v of ["bob;alice", "12;13"]) { f.field("whitelist").value = v; f.save(); assert.match(f.field("whitelist").error, /matches nobody/, v); await f.finish(); }
  f.field("whitelist").value = "@Bob_1, 12"; f.save(); assert.equal(f.field("whitelist").error, null); await f.finish();
});
