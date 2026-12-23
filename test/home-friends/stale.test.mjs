// The Friends page asks again: old "who is online" answers, lost origins, dates and lists show no error, they only stay wrong, away or cost requests.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, later, load } from "../kit.mjs";

/** Just enough of a ctx: `each` gives the cards, also those that `add` brings later, `again` is the core's own with the waits cut short. */
function world({ hash = "", ids = [1, 2, 3] } = {}) {
  const page = fakePage(`https://www.roblox.com/users/friends${hash}`), P = Object.getPrototypeOf(page.body), urls = [], life = new AbortController();
  P.hasAttribute = function (k) { return this.getAttribute(k) !== null; };
  P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ""); else this.removeAttribute(k); };
  P.before = function (e) { this.insertAdjacentElement("beforebegin", e); }; P.after = function (e) { this.insertAdjacentElement("afterend", e); };
  globalThis.getComputedStyle = () => ({ display: "flex", textAlign: "left" });
  globalThis.sessionStorage = { getItem: () => null, setItem() {} };
  Object.defineProperty(P, "childElementCount", { get() { return this.children.length; }, configurable: true });
  P.replaceChildren = function (...list) { for (const k of this.children) k.remove(); this.kids = []; this.append(...list); };
  const card = (id) => page.el("li", { id, class: "avatar-card" }), cards = ids.map(card), ul = page.el("ul", {}, ...cards), tries = [], meet = [];
  page.body.append(ul);
  const ctx = {
    signal: life.signal, get: () => false, watch() {}, undo() {}, url: (run) => urls.push(run), on: (t, type, run) => t.addEventListener(type, run), after() {}, place: () => async () => {},
    each: (sel, run) => { if (/li\.avatar-card$/.test(sel)) { meet.push(run); for (const c of cards) run(c); } },
    async again(go) { for (let i = 0; i < 3; i++) { tries.push(i); try { return await go(); } catch (e) { if (e.status > 399 && e.status < 500) return; } await later(5); } },
  };
  return { page, ctx, tries, add(id) { const c = card(id); cards.push(c); ul.append(c); for (const run of meet) run(c); }, go(h) { location.hash = h; for (const run of urls) run(location); } };
}
const UI = `const el = () => document.createElement("div"), part = (o) => { (globalThis.__parts ??= {})[o.label] = o; return { el: el(), set() {}, ...o }; };
  export const button = part, iconButton = part, enter = async () => {}, exit = enter, icon = el, mask = (e) => e, tip = (e) => e, mount = () => ({ box: globalThis.__box = el() }), oops = () => {}, pageCss = () => {}, real = () => true;`;
/** `test()` becomes `want` and stays that. Not a fixed time: on a busy computer nothing is there yet. */
const soon = async (test, want, why) => { const is = () => JSON.stringify(test()) === JSON.stringify(want); for (let i = 0; i < 400 && !is(); i++) await later(10); await later(30); assert.deepEqual(test(), want, why); };
const FORMAT = `export const ago = () => "1d ago", date = () => "", dateTime = date, many = (n, one) => n + " " + one, short = String, byName = (a, b) => a < b ? -1 : a > b ? 1 : 0;`; // the real one needs the settings
const GRID = {
  "ui": UI, "ui/float.shared": `export const openMenu = (at, o) => { globalThis.__menu = o.items; return { el: document.createElement("div") }; }, select = (o) => { globalThis.__sort = o; return { el: document.createElement("div"), set() {} }; };`,
  "features/home-friends/data/saved.shared": "export const onSaved = () => {}, readCats = async () => ({ defs: [], assign: {}, titles: {} }), readPins = async () => [];",
  "core/store": "export const readFor = async () => ({}), watchFor = () => () => {};", "core/net": "export const whoIs = async () => 9;",
  "features/home-friends/friends/organize": "export const openOrganize = 0;", "ui/flow.shared": "export const reorder = (ul, move) => move();",
  "features/home-friends/friends/lookups": "export const kinds = async (c, ids) => { globalThis.__asked.push(ids.length); await globalThis.__hold; return new Map(ids.filter((i) => i !== globalThis.__out).map((i) => [i, 'online'])); };",
};

test("who is online: asked again after 20 s, by a press, on the way back to the tab and when the page is looked at again", async () => {
  const w = world(), asked = globalThis.__asked = [], now = Date.now; let skip = 0;
  Date.now = () => now() + skip;
  try {
    const m = await load("features/home-friends/friends/grid.feature.ts", { stub: GRID });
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
  m.showRequests(w.ctx, 9, new Set()); await later(40);
  assert.equal(asked.length, 1); assert.deepEqual(waits, [], "no round of its own");
});

test("filters: a friend nobody asked about yet makes a count unknown, not 0; a remembered filter says that it is checking", async () => {
  // breaks when Online and In game leave the menu after scrolling to more friends or after an answer with holes, or "No friends match" stands there before anybody was asked about
  const w = world({ ids: [1, 2] }); globalThis.__asked = [];
  const m = await load("features/home-friends/friends/grid.feature.ts", { stub: GRID });
  const offers = () => { globalThis.__parts["Filter"].onPress(); return globalThis.__menu; }, online = () => offers().find((i) => i.label === "Online"), said = () => globalThis.__box.querySelector("p").textContent;
  const both = () => offers().filter((i) => /^(Online|In game)$/.test(i.label)).map((i) => `${i.label} ${i.hint ?? "?"}`);
  await m.start(w.ctx); await soon(both, ["Online ?", "In game ?"]);
  online().onPress(); await soon(both, ["Online 2"], "0 is known: In game is not offered");
  online().onPress(); // the filter is off again
  w.add(3); await soon(both, ["Online ?", "In game ?"], "nobody asked about the third");
  w.add(4); globalThis.__out = 3; online().onPress(); await soon(() => [globalThis.__asked.at(-1), both()], [2, ["Online ?", "In game ?"]], "asked about two, and Roblox left one out"); delete globalThis.__out;

  let answer; globalThis.__hold = new Promise((ok) => { answer = ok; });
  try {
    const back = world({ ids: [1, 2] }); sessionStorage.getItem = () => '{"key":"ingame","sort":"pinned"}';
    await m.start(back.ctx); await soon(said, "Checking who is online…");
    answer(); await soon(said, "No friends on this page match this filter.");
  } finally { delete globalThis.__hold; }
});

test("filters: a remembered Online whose first answer is lost shows everybody, and filters once Roblox has answered", async () => {
  // breaks when one lost answer drops the filter until a reload, hides every friend, or leaves "Couldn't check" standing beside a good answer
  const w = world({ ids: [1, 2] }), waits = []; globalThis.__asked = []; w.ctx.after = (ms, run) => { waits.push(ms); w.later = run; };
  sessionStorage.getItem = () => '{"key":"online","sort":"pinned"}';
  const m = await load("features/home-friends/friends/grid.feature.ts", { stub: GRID }), now = () => [globalThis.__box.querySelector("p").textContent, document.querySelectorAll(".avatar-card").map((c) => c.hasAttribute("data-rx-out"))];
  globalThis.__hold = Promise.reject(new Error("lost")); globalThis.__hold.catch(() => {});
  try {
    await m.start(w.ctx); await soon(now, ["Couldn't check who is online.", [false, false]]); assert.deepEqual(waits, [15_000]);
    delete globalThis.__hold; globalThis.__out = 2; w.later(); await soon(now, ["", [false, true]], "asked again by itself");
  } finally { delete globalThis.__hold; delete globalThis.__out; }
});

test("by name: a name that Roblox writes after its card moves the card", async () => {
  const w = world({ ids: [1, 2] }), cards = document.querySelectorAll(".avatar-card"), order = () => cards.map((c) => c.style.order), name = (i, text) => { const a = document.createElement("a"); a.setAttribute("class", "avatar-name"); a.append(text); cards[i].append(a); };
  await (await load("features/home-friends/friends/grid.feature.ts", { stub: GRID })).start(w.ctx);
  globalThis.__sort.onChange("name"); await soon(order, ["0", "1"], "User 1, User 2");
  name(0, "Zoe"); name(1, "Amy"); await soon(order, ["1", "0"]);
});

const dates = (answer) => { globalThis.__answer = answer; return load("features/home-friends/friends/requests-tab.ts", { stub: { "ui": UI, "core/format": FORMAT, "features/home-friends/friends/requests-panel": "export const openRequests = 0;", "core/net": "export const whoIs = async () => 9, read = async (l, url, o) => { globalThis.__asked.push(url); return o.parse(await globalThis.__answer()); };" } }); };
const asks = (ids, sentAt = new Date(Date.now() - 86_400_000).toISOString()) => ids.map((id) => ({ id, friendRequest: { sentAt } })); // one time for all, or their order hangs on the clock
test("request dates: a new visit asks at once, also while an older try still sleeps after a lost answer", async () => {
  const w = world({ hash: "#!/friend-requests" }), asked = globalThis.__asked = [];
  w.ctx.again = async (go) => { try { await go(); } catch { await new Promise(() => {}); } }; // asleep for good
  const m = await dates(() => { if (asked.length === 1) throw new Error("lost"); return { data: asks([1, 2, 3]), nextPageCursor: null }; });
  m.showRequests(w.ctx, 9, new Set()); await soon(() => asked.length, 1);
  w.go("#!/friends"); w.go("#!/friend-requests");
  await soon(() => [asked.length, document.querySelectorAll(".rx-rq-sent").length], [2, 3]);
});
test("request dates: friends' cards that are still on the page ask for no more pages", async () => {
  const w = world(), asked = globalThis.__asked = [];
  const m = await dates(() => ({ data: asks(Array.from({ length: 100 }, (_, i) => asked.length * 1000 + i)), nextPageCursor: "more" }));
  w.go("#!/friend-requests"); m.showRequests(w.ctx, 9, new Set([1, 2, 3])); await soon(() => asked.length, 1, "the first visit: not up to ten");
  w.go("#!/friends"); w.add(7); w.go("#!/friend-requests"); await soon(() => asked.length, 2, "and the next one, after more friends were on the page");
  w.add(4); await soon(() => asked.length, 11, "a request without a date does ask on");
});

/** The All requests window with a list that fits five rows. __answer(url) is Roblox. */
const PANEL = {
  "ui": UI, "core/format": FORMAT, "core/net": "export const whoIs = async () => 9, read = async (l, url, o) => o.parse(await globalThis.__answer(url)), sleep = async () => {};", "features/home-friends/friends/organize": "export const openOrganize = 0;",
  "ui/flow.shared": `const el = (t = "") => { const e = document.createElement("div"); e.textContent = t; return e; }; export const badge = el, chip = (o) => { globalThis.__chips[o.label] = o; return { el: el(), set() {} }; }, emptyState = (o) => { const e = el(o.title); e.setAttribute("class", "none"); return e; }, failed = el, skeleton = () => el();`,
  "ui/float.shared": `export const select = (o) => { globalThis.__sort = o; return { el: document.createElement("div"), set() {} }; };`, "ui/forms.shared": `export const checkbox = () => ({ el: document.createElement("div") }), searchField = checkbox;`,
  "ui/list.shared": `export const list = (o) => { const el = document.createElement("ul"), made = new Map(); return { el, items(all) { // five rows fit on this screen
    const now = all.slice(0, 5); for (const [k, e] of made) if (!now.some((r) => o.key(r) === k)) { e.remove(); made.delete(k); } for (const r of now) if (!made.has(o.key(r))) { const e = o.row(r); made.set(o.key(r), e); el.append(e); } } }; };`,
  "ui/window.shared": `export const openDialog = (o) => { const body = document.createElement("div"); body.append(...o.body); document.body.append(body); return { body, close: o.onClose, closed: new Promise(() => {}) }; };`,
  "features/home-friends/data/saved.shared": "export const onSaved = () => {}, readCats = async () => ({ defs: [], assign: {}, titles: {} });",
  "features/home-friends/data/api.shared": "export const people = async (l, ids) => new Map(ids.map((id) => [id, { id, name: `n${id}`, displayName: `N${id}`, verified: false }]));",
};
test("all requests: roles only for the rows on screen, and no \"Nobody matches\" before it is known", async () => {
  // breaks when opening the window asks about everybody, or an empty list claims something while people are still looked up, or after that failed
  const w = world({ hash: "#!/friend-requests", ids: [] }), asked = [], chips = globalThis.__chips = {}, all = Array.from({ length: 26 }, (_, i) => i + 1); let hold = null, lost = 0;
  fakeChrome(); w.ctx.get = () => true;
  globalThis.__answer = async (url) => {
    const who = Number(/\/users\/(\d+)\/groups/.exec(url)?.[1]);
    if (who) { asked.push(who); await hold; if (who === lost) throw new Error("lost"); return { data: [] }; }
    if (/friends\/requests/.test(url)) return { data: asks(all), nextPageCursor: null };
    if (/multiProfileInsights/.test(url)) return { userInsights: [{ targetUser: "1", profileInsights: [{ accountCreationDateInsight: { accountCreatedDateTime: { seconds: 1200000000 } } }] }] };
    return { id: Number(url.split("/").at(-1)), created: "2015-01-01T00:00:00Z", isBanned: false };
  };
  const m = await load("features/home-friends/friends/requests-panel.ts", { stub: PANEL });
  const d = m.openRequests(w.ctx, 9), none = () => document.querySelector(".none")?.textContent;
  await soon(() => asked.toSorted((a, b) => a - b), [1, 2, 3, 4, 5]);
  let go; hold = new Promise((ok) => { go = ok; }); lost = 26;
  chips["Roblox Staff"].onPress(); await soon(() => [asked.length, none()], [26, "Checking…"], "now everybody, each once");
  go(); await soon(none, "Nobody found yet", "one answer got lost");
  lost = 0; globalThis.__parts["Check everyone"].onPress(); await soon(() => [asked.length, none()], [27, "Nobody matches"], "only the lost one again");
  d.close();
});

test("all requests: Staff, or Notable first, chosen while the list still loads: who comes later is looked up too", async () => {
  // breaks when only those who are there at the press are asked about, or more than 40 unknown people are skipped without a word
  for (const choose of [() => globalThis.__chips["Roblox Staff"].onPress(), () => globalThis.__sort.onChange("priority")]) {
    const w = world({ hash: "#!/friend-requests", ids: [] }), chips = globalThis.__chips = {}; let go; const second = new Promise((ok) => { go = ok; });
    fakeChrome(); w.ctx.get = () => true;
    globalThis.__answer = async (url) => {
      if (/friends\/requests/.test(url)) { if (!/cursor/.test(url)) return { data: asks([1, 2, 3]), nextPageCursor: "p2" }; await second; return { data: asks(Array.from({ length: 60 }, (_, i) => 101 + i)), nextPageCursor: null }; }
      if (/groups\/1200769\/users/.test(url)) return { data: [{ user: { userId: 150 }, role: { rank: 9, name: "Admin" } }], nextPageCursor: null };
      return /multiProfileInsights/.test(url) ? { userInsights: [] } : /users\/\d+$/.test(url) ? { id: Number(url.split("/").at(-1)), isBanned: false } : { data: [], nextPageCursor: null };
    };
    const d = (await load("features/home-friends/friends/requests-panel.ts", { stub: PANEL })).openRequests(w.ctx, 9), rows = () => document.querySelectorAll(".who a").map((e) => e.textContent);
    await soon(() => [rows().length, "Roblox Staff" in chips], [3, true]);
    choose(); await later(20); go(); await soon(() => rows().includes("N150"), true, "among the five on screen");
    d.close();
  }
});

test("who unfriended you: a lost friends list is asked for again, and compared once", async () => {
  const w = world(), asked = globalThis.__asked = [];
  const m = await load("features/home-friends/friends/notice.feature.ts", { stub: {
    "core/net": "export const whoIs = async () => 9;", "features/home-friends/data/saved.shared": "export const onSaved = () => {};", "features/home-friends/friends/gone": "export const showGone = 0;", "features/home-friends/friends/tab.shared": "export const onGrid = (ctx, run) => { run({}); run(null); run({}); };",
    "features/home-friends/data/store.shared": "export const readTracking = async () => ({ gone: [] }), trackVisit = async (me, now) => { globalThis.__asked.push(`compared ${now.length}`); };",
    "features/home-friends/data/api.shared": "export const friendsOf = async () => { if (globalThis.__asked.push('list') === 1) throw new Error('lost'); return [1, 2]; };",
  } });
  await m.start(w.ctx); await soon(() => asked, ["list", "list", "compared 2"]);
});
test("the trusted friend button comes after a lost answer", async () => {
  const w = world(), asked = globalThis.__asked = []; w.ctx.get = (id) => id === "friends.trusted";
  w.page.body.append(w.page.el("div", { class: "head" }, w.page.el("button", {}, "message")));
  const m = await load("features/home-friends/profile/actions.feature.ts", { stub: {
    "ui": UI, "ui/flow.shared": "export const badge = 0, swap = 0;", "ui/toast.shared": "export const toast = 0;", "ui/window.shared": "export const confirm = 0;", "core/net": "export const whoIs = async () => 9;",
    "features/home-friends/profile/header": `export const HEADER = ".head", target = () => 42, labelOf = (n) => n.textContent, nameOf = 0;`,
    "features/home-friends/profile/friend-actions": "export const cancelRequest = 0, sendTrust = 0, trustStatus = async () => { if (globalThis.__asked.push(1) === 1) throw new Error('lost'); return 'Friends'; };",
  } });
  await m.start(w.ctx); await soon(() => [asked.length, document.querySelector("[data-rx=trusted]")?.hidden], [2, false]);
});
