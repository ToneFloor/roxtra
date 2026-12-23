// The Friends page asks again: old "who is online" answers, lost origins and refused request dates show no error, they only stay wrong or cost requests.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, later, load } from "../kit.mjs";

/** Just enough of a ctx: `each` gives the cards, `again` is the core's own with the waits cut short. */
function world({ hash = "", ids = [1, 2, 3] } = {}) {
  const page = fakePage(`https://www.roblox.com/users/friends${hash}`), P = Object.getPrototypeOf(page.body), urls = [], life = new AbortController();
  P.hasAttribute = function (k) { return this.getAttribute(k) !== null; };
  P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ""); else this.removeAttribute(k); };
  P.before = function (e) { this.insertAdjacentElement("beforebegin", e); }; P.after = function (e) { this.insertAdjacentElement("afterend", e); };
  globalThis.getComputedStyle = () => ({ display: "flex", textAlign: "left" });
  globalThis.sessionStorage = { getItem: () => null, setItem() {} };
  const cards = ids.map((id) => page.el("li", { id, class: "avatar-card" })), ul = page.el("ul", {}, ...cards), tries = [];
  page.body.append(ul);
  const ctx = {
    signal: life.signal, get: () => false, watch() {}, undo() {}, url: (run) => urls.push(run), on: (t, type, run) => t.addEventListener(type, run), after() {}, place: () => async () => {},
    each: (sel, run) => { if (/li\.avatar-card$/.test(sel)) for (const c of cards) run(c); },
    async again(go) { for (let i = 0; i < 3; i++) { tries.push(i); try { return await go(); } catch (e) { if (e.status > 399 && e.status < 500) return; } await later(5); } },
  };
  return { page, ctx, tries, go(h) { location.hash = h; for (const run of urls) run(location); } };
}
const UI = `const el = () => document.createElement("div"), part = (o) => ({ el: el(), set() {}, ...o });
  export const button = part, iconButton = part, enter = async () => {}, icon = el, mask = (e) => e, tip = (e) => e, mount = () => ({ box: el() }), oops = () => {}, pageCss = () => {}, real = () => true;`;

test("who is online: asked again after 20 s, by a press, on the way back to the tab and when the page is looked at again", async () => {
  const w = world(), asked = globalThis.__asked = [], now = Date.now; let skip = 0;
  Date.now = () => now() + skip;
  try {
    const m = await load("features/home-friends/friends/grid.feature.ts", { stub: {
      "ui": UI, "ui/float.shared": `export const openMenu = () => {}, select = (o) => { globalThis.__sort = o; return { el: document.createElement("div"), set() {} }; };`,
      "features/home-friends/data/saved.shared": "export const onSaved = () => {}, readCats = async () => ({ defs: [], assign: {}, titles: {} }), readPins = async () => [];",
      "core/store": "export const readFor = async () => ({}), watchFor = () => () => {};", "core/net": "export const whoIs = async () => 9;",
      "features/home-friends/friends/organize": "export const openOrganize = 0;", "ui/flow.shared": "export const reorder = (ul, move) => move();",
      "features/home-friends/friends/lookups": "export const kinds = async (c, ids) => { globalThis.__asked.push(ids.length); return new Map(ids.map((i) => [i, 'online'])); };",
    } });
    await m.start(w.ctx); await later(10);
    const press = async () => { globalThis.__sort.onChange("recent"); await later(10); };
    await press(); assert.deepEqual(asked, [3]);
    await press(); assert.deepEqual(asked, [3], "a fresh answer is used");
    skip += 21_000; await press(); assert.deepEqual(asked, [3, 3], "a press");
    skip += 21_000; w.go("#!/friend-requests"); await later(10); assert.equal(asked.length, 2, "not while another tab is open");
    w.go("#!/friends"); await later(10); assert.equal(asked.length, 3, "back on the tab");
    skip += 21_000; w.page.show(false); w.page.show(true); await later(10); assert.equal(asked.length, 4, "looked at again");
    w.page.show(false); w.page.show(true); await later(10); assert.equal(asked.length, 4);
  } finally { Date.now = now; }
});

test("Friended from: cards whose answer got lost ask again, in one request", async () => {
  const w = world(), asked = globalThis.__asked = []; globalThis.performance.getEntriesByType ??= () => [];
  const m = await load("features/profile/origin.feature.ts", { stub: {
    "ui": UI, "features/home-friends/public": `export const CARD = "ul>li.avatar-card", cardId = (li) => Number(li.id), isBanned = () => false, onFriends = () => true, owner = async () => 9, putLast = (li, el) => li.append(el);`,
    "features/profile/insights.shared": `export const manyInsights = async (l, ids) => { globalThis.__asked.push(ids.length); if (globalThis.__asked.length === 1) throw new Error("lost"); return new Map(ids.map((i) => [i, { origin: "Friended from a game" }])); };`,
  } });
  const lines = () => document.querySelectorAll(".rx-origin").map((e) => e.textContent);
  await m.start(w.ctx);
  assert.deepEqual(lines(), ["", "", ""], "the line has its place before the answer");
  await later(150);
  assert.deepEqual(asked, [3, 3]);
  assert.deepEqual(lines(), Array(3).fill("Friended from a game"));
});

test("request dates: a clear no is not asked again", async () => {
  const w = world({ hash: "#!/friend-requests" }), asked = globalThis.__asked = [], waits = [];
  w.ctx.after = (ms) => { waits.push(ms); };
  const m = await load("features/home-friends/friends/requests-tab.ts", { stub: { "ui": UI, "features/home-friends/friends/requests-panel": "export const openRequests = 0;", "core/net": `export const whoIs = async () => 9, read = async () => { globalThis.__asked.push(1); throw Object.assign(new Error("no"), { status: 403 }); };` } });
  m.showRequests(w.ctx, 9); await later(40);
  assert.equal(asked.length, 1); assert.deepEqual(waits, [], "no round of its own");
});
