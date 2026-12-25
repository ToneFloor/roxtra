// The Friends page asks again: old "who is online" answers, lost origins, dates and lists show no error, they only stay wrong, away or cost requests.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, later, load } from "../kit.mjs";

/** Just enough of a ctx: `each` gives the cards, also those that `add` brings later, and hears when `drop` takes one away. `again` is the core's own with the waits cut short. */
function world({ hash = "", ids = [1, 2, 3] } = {}) {
  const page = fakePage(`https://www.roblox.com/users/friends${hash}`), P = Object.getPrototypeOf(page.body), urls = [], life = new AbortController();
  P.hasAttribute = function (k) { return this.getAttribute(k) !== null; };
  P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ""); else this.removeAttribute(k); };
  P.checkVisibility = () => true;
  P.before = function (e) { this.insertAdjacentElement("beforebegin", e); }; P.after = function (e) { this.insertAdjacentElement("afterend", e); };
  globalThis.getComputedStyle = () => ({ display: "flex", textAlign: "left" });
  globalThis.sessionStorage = { getItem: () => null, setItem() {} };
  Object.defineProperty(P, "childElementCount", { get() { return this.children.length; }, configurable: true });
  P.replaceChildren = function (...list) { for (const k of this.children) k.remove(); this.kids = []; this.append(...list); };
  const card = (id) => page.el("li", { id, class: "avatar-card" }), cards = ids.map(card), ul = page.el("ul", {}, ...cards), tries = [], meet = [], left = new Map(), see = (run, c) => left.set(c, run(c));
  page.body.append(ul);
  const ctx = {
    signal: life.signal, get: () => false, watch() {}, undo() {}, url: (run) => urls.push(run), on: (t, type, run) => t.addEventListener(type, run), back: (_, run) => document.addEventListener("visibilitychange", () => { if (!document.hidden) run(); }), after() {}, place: () => async () => {},
    each: (sel, run) => { if (/li\.avatar-card$/.test(sel)) { meet.push(run); for (const c of cards) see(run, c); } },
    async again(go) { for (let i = 0; i < 3; i++) { tries.push(i); try { return await go(); } catch (e) { if (e.status > 399 && e.status < 500) return; } await later(5); } },
  };
  return { page, ctx, tries, add(id) { const c = card(id); cards.push(c); ul.append(c); for (const run of meet) see(run, c); }, drop(id) { const c = cards.find((e) => e.id === String(id)); c.remove(); left.get(c)?.(); }, go(h) { location.hash = h; for (const run of urls) run(location); } };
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
    await m.start(w.ctx); await soon(now, ["Couldn't check who is online. Trying again soon.", [false, false]]); assert.deepEqual(waits, [15_000]);
    delete globalThis.__hold; globalThis.__out = 2; w.later(); await soon(now, ["Couldn't check 1 friend, so they are hidden.", [false, true]], "asked again by itself, and the line says who is missing");
    delete globalThis.__out; w.page.show(false); w.page.show(true); await soon(now, ["", [false, false]], "back on the page: asked about again");
  } finally { delete globalThis.__hold; delete globalThis.__out; }
});

test("filters: Online pressed and the answer lost: it stays chosen and is asked for again, until something else is chosen", async () => {
  // breaks when one lost answer drops the choice or hides every friend, when "Trying again" stands there and nobody does, when an order drops the filter that still waits, or when the order by who is online is looked up without a word
  const w = world({ ids: [1, 2] }), asked = globalThis.__asked = [], waits = []; let view = {}; w.ctx.after = (ms, run) => { waits.push(ms); w.later = run; }; sessionStorage.setItem = (k, v) => { view = JSON.parse(v); };
  const m = await load("features/home-friends/friends/grid.feature.ts", { stub: GRID }), said = () => globalThis.__box.querySelector("p").textContent, menu = () => { globalThis.__parts["Filter"].onPress(); return globalThis.__menu; };
  const now = () => [said(), view.key, document.querySelectorAll(".avatar-card").map((c) => c.hasAttribute("data-rx-out"))], choose = (name) => menu().find((i) => i.label === name).onPress(), lose = () => { globalThis.__hold = Promise.reject(new Error("lost")); globalThis.__hold.catch(() => {}); };
  try {
    await m.start(w.ctx); assert.equal(menu().some((i) => i.label === "Clear filters"), false, "no filter is on");
    lose(); choose("Online"); await soon(now, ["Couldn't check who is online. Trying again soon.", "online", [false, false]]); assert.deepEqual([asked.length, waits], [1, [15_000]]);
    w.later(); await soon(() => [asked.length, ...now()], [4, "Couldn't check who is online.", "online", [false, false]], "three tries, and then it says no more than it does");
    assert.equal(menu().at(-1).label, "Clear filters"); choose("Clear filters"); await soon(now, ["", "all", [false, false]]);
    choose("Online"); await soon(() => [asked.length, said()], [5, "Couldn't check who is online. Trying again soon."]);
    choose("Clear filters"); w.later(); await soon(() => [asked.length, ...now()], [5, "", "all", [false, false]], "nobody wants to know any more");
    choose("Online"); await soon(() => asked.length, 6); delete globalThis.__hold; globalThis.__out = 2; w.later(); await soon(now, ["Couldn't check 1 friend, so they are hidden.", "online", [false, true]], "asked again by itself");
    let answer; const wait = () => { globalThis.__hold = new Promise((ok) => { answer = ok; }); };
    choose("Clear filters"); wait(); globalThis.__sort.onChange("recent"); await soon(said, "Checking who is online…"); answer(); await soon(said, "");
    wait(); choose("Online"); globalThis.__sort.onChange("name"); answer(); await soon(() => [view.key, view.sort], ["online", "name"], "an order chosen while the filter still waits");
  } finally { delete globalThis.__hold; delete globalThis.__out; }
});

test("by name: a name that Roblox writes after its card moves the card", async () => {
  const w = world({ ids: [1, 2] }), cards = document.querySelectorAll(".avatar-card"), order = () => cards.map((c) => c.style.order), name = (i, text) => { const a = document.createElement("a"); a.setAttribute("class", "avatar-name"); a.append(text); cards[i].append(a); };
  await (await load("features/home-friends/friends/grid.feature.ts", { stub: GRID })).start(w.ctx);
  globalThis.__sort.onChange("name"); await soon(order, ["0", "1"], "User 1, User 2");
  name(0, "Zoe"); name(1, "Amy"); await soon(order, ["1", "0"]);
});

const dates = (answer) => { globalThis.__answer = answer; return load("features/home-friends/friends/requests-tab.ts", { stub: { "ui": UI, "core/format": FORMAT, "features/home-friends/friends/requests-panel": "export const openRequests = 0;", "core/net": "export const whoIs = async () => 9, read = async (l, url, o) => { globalThis.__asked.push(url); return o.parse(await globalThis.__answer(url)); };" } }); };
const asks = (ids, sentAt = new Date(Date.now() - 86_400_000).toISOString()) => ids.map((id) => ({ id, friendRequest: { sentAt } })); // one time for all, or their order hangs on the clock
/** The people of `waiting`, the newest first, as Roblox gives them: a cursor names the request before its page. */
const pages = (waiting, SENT = new Date(Date.now() - 86_400_000).toISOString()) => (url) => { const at = waiting.indexOf(Number(new URL(url).searchParams.get("cursor"))) + 1, part = waiting.slice(at, at + 100); return { data: asks(part, SENT), nextPageCursor: waiting.length > at + 100 ? String(part.at(-1)) : null }; };
const many = () => Array.from({ length: 350 }, (_, i) => 1001 + i), dated = () => document.querySelectorAll(".rx-rq-sent").length;
test("request dates: a new visit asks at once, also while an older try still sleeps after a lost answer", async () => {
  const w = world({ hash: "#!/friend-requests" }), asked = globalThis.__asked = [];
  w.ctx.again = async (go) => { try { await go(); } catch { await new Promise(() => {}); } }; // asleep for good
  const m = await dates(() => { if (asked.length === 1) throw new Error("lost"); return { data: asks([1, 2, 3]), nextPageCursor: null }; });
  m.showRequests(w.ctx, 9, new Set()); await soon(() => asked.length, 1);
  w.go("#!/friends"); w.go("#!/friend-requests");
  await soon(() => [asked.length, document.querySelectorAll(".rx-rq-sent").length], [2, 3]);
});
test("request dates: friends' cards that are still on the page ask for no more pages", async () => {
  const w = world(), asked = globalThis.__asked = [], m = await dates(pages(many()));
  w.go("#!/friend-requests"); m.showRequests(w.ctx, 9, new Set([1, 2, 3])); await soon(() => asked.length, 1, "the first visit: not up to ten");
  w.go("#!/friends"); w.add(7); w.go("#!/friend-requests"); await soon(() => asked.length, 2, "and the next one, after more friends were on the page");
  w.add(1250); await soon(() => [asked.length, dated()], [5, 1], "a request further down does: the first page again, then on to the third");
});
test("request dates: a request that came in since gets its date from the first page, and no later page is read", async () => {
  // breaks when its card stays without a date, when over 100 requests are read to the end for it, or when a card that is in no list is asked about without end
  const w = world({ hash: "#!/friend-requests", ids: [1001, 1002] }), waiting = many(); let asked = globalThis.__asked = [];
  (await dates(pages(waiting))).showRequests(w.ctx, 9, new Set()); await soon(() => [asked.length, dated()], [1, 2]);
  waiting.unshift(5); w.add(5); await soon(() => [asked.length, dated()], [2, 3]);
  const e = world({ hash: "#!/friend-requests", ids: [] }), few = []; asked = globalThis.__asked = [];
  (await dates(pages(few))).showRequests(e.ctx, 9, new Set()); e.go("#!/friend-requests"); await soon(() => asked.length, 1);
  few.push(8); e.add(8); await soon(() => [asked.length, dated()], [2, 1], "nobody was waiting before");
  e.add(77); await soon(() => asked.length, 3); e.go("#!/friend-requests"); await soon(() => [asked.length, dated()], [3, 1], "Roblox does not list this one");
});

/** The All requests window with a list that fits five rows. __answer(url) is Roblox. */
const PANEL = {
  "ui": UI, "core/format": FORMAT, "core/net": "export const whoIs = async () => 9, read = async (l, url, o) => o.parse(await globalThis.__answer(url)), sleep = async () => {};", "features/home-friends/friends/organize": "export const openOrganize = 0;",
  "ui/flow.shared": `const el = (t = "") => { const e = document.createElement("div"); e.textContent = t; return e; }; export const badge = el, chip = (o) => { globalThis.__chips[o.label] = o; return { el: el(), set() {} }; }, emptyState = (o) => { const e = el(o.title); e.setAttribute("class", "none"); return e; }, noMatch = () => emptyState({ title: "Nothing matches" }), failed = el, skeleton = () => el();`,
  "ui/float.shared": `export const select = (o) => { globalThis.__sort = o; return { el: document.createElement("div"), set() {} }; };`, "ui/forms.shared": `export const checkbox = () => ({ el: document.createElement("div") }), searchField = (o) => { globalThis.__search = o.onSearch; return checkbox(); };`,
  "ui/list.shared": `export const list = (o) => { const el = document.createElement("ul"), made = new Map(); return { el, items(all) { // five rows fit on this screen
    const now = all.slice(0, 5); for (const [k, e] of made) if (!now.some((r) => o.key(r) === k)) { e.remove(); made.delete(k); } for (const r of now) if (!made.has(o.key(r))) { const e = o.row(r); made.set(o.key(r), e); el.append(e); } } }; };`,
  "ui/window.shared": `export const openDialog = (o) => { const body = document.createElement("div"); body.append(...o.body); document.body.append(body); return { body, close: o.onClose, closed: new Promise(() => {}) }; };`,
  "features/home-friends/data/saved.shared": "export const onSaved = () => {}, readCats = async () => ({ defs: [], assign: {}, titles: {} });",
  "features/home-friends/data/api.shared": "export const people = async (l, ids) => new Map(ids.map((id) => [id, { id, name: `n${id}`, displayName: `N${id}`, verified: false }]));",
};
test("all requests: roles only for the rows on screen, and no \"Nothing matches\" before it is known", async () => {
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
  lost = 0; globalThis.__parts["Check everyone"].onPress(); await soon(() => [asked.length, none()], [27, "Nothing matches"], "only the lost one again");
  d.close();
});

test("all requests: Staff, or Notable first, chosen while the list still loads: who comes later is looked up too", async () => {
  // breaks when only those who are there at the press are asked about, more than 40 unknown people are skipped without a word, or somebody's tags stay as they were when the next fact about them comes (150: first the date, then the role)
  for (const choose of [() => globalThis.__chips["Roblox Staff"].onPress(), () => globalThis.__sort.onChange("priority")]) {
    const w = world({ hash: "#!/friend-requests", ids: [] }), chips = globalThis.__chips = {}; let go; const second = new Promise((ok) => { go = ok; });
    fakeChrome(); w.ctx.get = () => true;
    globalThis.__answer = async (url) => {
      if (/friends\/requests/.test(url)) { if (!/cursor/.test(url)) return { data: asks([1, 2, 3]), nextPageCursor: "p2" }; await second; return { data: asks(Array.from({ length: 60 }, (_, i) => 101 + i)), nextPageCursor: null }; }
      if (/groups\/1200769\/users/.test(url)) await later(30);
      if (/groups\/1200769\/users/.test(url)) return { data: [{ user: { userId: 150 }, role: { rank: 9, name: "Admin" } }], nextPageCursor: null };
      return /multiProfileInsights/.test(url) ? { userInsights: [{ targetUser: "150", profileInsights: [{ accountCreationDateInsight: { accountCreatedDateTime: { seconds: 1200000000 } } }] }] } : /users\/\d+$/.test(url) ? { id: Number(url.split("/").at(-1)), isBanned: false } : { data: [], nextPageCursor: null };
    };
    const d = (await load("features/home-friends/friends/requests-panel.ts", { stub: PANEL })).openRequests(w.ctx, 9), rows = () => document.querySelectorAll(".who a").map((e) => e.textContent);
    await soon(() => [rows().length, "Roblox Staff" in chips], [3, true]);
    choose(); await later(20); go(); await soon(() => rows().includes("N150"), true, "among the five on screen");
    d.close();
  }
});

test("all requests: who was answered leaves the open window, and nobody else", async () => {
  // breaks when an answered person stays, a card that only went with Roblox's turned page takes its row along, one answer costs the whole list again, or a lost answer or the look itself empties the list or the search
  const w = world({ hash: "#!/friend-requests", ids: [1, 2, 250] }), timers = [], asked = [], clock = Date.now, SENT = new Date(clock() - 86_400_000).toISOString(), waiting = Array.from({ length: 260 }, (_, i) => i + 1), answer = (id) => waiting.splice(waiting.indexOf(id), 1);
  let skip = 0, lost = false, hold = null, go; Date.now = () => clock() + skip; w.ctx.after = (ms, run) => { timers.push([ms, run]); };
  fakeChrome(); globalThis.__chips = {};
  globalThis.__answer = async (url) => {
    const from = Number(new URL(url).searchParams.get("cursor")); asked.push(from); await hold; if (lost) throw new Error("lost");
    const rest = waiting.filter((i) => i > from); return { data: asks(rest.slice(0, 100), SENT), nextPageCursor: rest.length > 100 ? String(rest[99]) : null };
  };
  const said = () => document.querySelector(".small").textContent, look = () => { const [ms, run] = timers.shift(); skip += ms; asked.length = 0; run(); return ms; }, press = () => globalThis.__parts["All requests"].onPress();
  try {
    (await load("features/home-friends/friends/requests-tab.ts", { stub: PANEL })).showRequests(w.ctx, 9, new Set()); await soon(() => asked, [0, 100, 200]);
    hold = new Promise((ok) => { go = ok; }); await press(); w.drop(2); await later(30); assert.equal(timers.length, 0, "not while the list still loads");
    go(); await soon(() => [said(), timers.length], ["260 of 260", 1]);
    look(); await soon(() => [asked, said(), timers.length], [[0], "260 of 260", 0], "a turned page: person 2 is still waiting");
    globalThis.__search("n25"); answer(250); w.drop(250);
    assert.ok(look() > 1500, "not twice in five seconds"); await soon(() => [asked, said(), document.querySelectorAll(".who a").map((a) => a.textContent)], [[200], "10 of 259", ["N25", "N251", "N252", "N253", "N254"]], "only their page is read, and the search stands");
    // their profile, opened from here in another tab, and back
    const back = () => { skip += 5000; w.page.show(false); w.page.show(true); };
    document.querySelectorAll(".who a")[1].dispatchEvent(new Event("click")); answer(251); lost = true; back();
    look(); await soon(() => [asked, said(), timers.length], [[200, 200, 200], "10 of 259", 0], "no answer takes nobody away");
    lost = false; back(); look(); await soon(() => [asked, said(), timers.length], [[200], "9 of 258", 1]);
    answer(1); look(); await soon(() => [asked, said(), timers.length], [[0], "9 of 257", 0], "and then the newest hundred");
    await press();
  } finally { Date.now = clock; }
});

test("all requests: the first page that the dates asked for is shared, and an empty list is read again on the way back", async () => {
  // breaks when opening the window sends the same request twice, or when "No friend requests" stands there after somebody sent one
  const w = world({ hash: "#!/friend-requests", ids: [] }), waiting = [], clock = Date.now; let asked = 0, go, skip = 0; const hold = new Promise((ok) => { go = ok; });
  fakeChrome(); globalThis.__chips = {}; Date.now = () => clock() + skip;
  globalThis.__answer = async (url) => { asked++; await hold; return pages(waiting)(url); };
  const now = () => [asked, document.querySelector(".none")?.textContent, document.querySelectorAll(".who a").map((a) => a.textContent)];
  try {
    (await load("features/home-friends/friends/requests-tab.ts", { stub: PANEL })).showRequests(w.ctx, 9, new Set()); w.go("#!/friend-requests"); await soon(() => asked, 1);
    await globalThis.__parts["All requests"].onPress(); await later(30); go(); await soon(now, [1, "No friend requests", []]);
    waiting.push(8); skip = 5000; w.page.show(false); w.page.show(true); await soon(now, [2, undefined, ["N8"]]);
    await globalThis.__parts["All requests"].onPress();
  } finally { Date.now = clock; }
});

test("all requests: a first page lost for the dates and the window: the way back loads the rest, also when the dates have filled the list meanwhile", async () => {
  // breaks when the window keeps "Roblox stopped answering" over a list that is there, or never reads its further pages
  const w = world({ hash: "#!/friend-requests", ids: [8] }), list = pages(Array.from({ length: 150 }, (_, i) => i + 1)), timers = [], asked = [], clock = Date.now; let skip = 0, lose; const first = new Promise((_, no) => { lose = no; });
  fakeChrome(); globalThis.__chips = {}; Date.now = () => clock() + skip; w.ctx.after = (ms, run) => { timers.push(run); };
  globalThis.__answer = async (url) => { asked.push(Number(new URL(url).searchParams.get("cursor"))); if (asked.length === 1) await first; return list(url); };
  const now = () => [asked, document.querySelector(".small").textContent, timers.length];
  try {
    (await load("features/home-friends/friends/requests-tab.ts", { stub: PANEL })).showRequests(w.ctx, 9, new Set()); await soon(() => asked, [0]);
    await globalThis.__parts["All requests"].onPress(); await later(30); lose(new Error("lost"));
    await soon(() => [asked, dated(), document.querySelectorAll(".who").length], [[0, 0], 1, 0], "the dates asked again by themselves");
    skip = 5000; w.page.show(false); w.page.show(true); await soon(now, [[0, 0, 100], "150 of 150", 1]);
    skip += 1500; timers.shift()(); await soon(now, [[0, 0, 100, 0], "150 of 150", 0], "and then who was answered meanwhile");
    await globalThis.__parts["All requests"].onPress();
  } finally { Date.now = clock; }
});

test("all requests: whom Roblox gives no date for is not checked, and only the button asks about them again", async () => {
  // breaks when a hole in Roblox's answer counts as checked, so New account and Veteran miss that person without a word, or when they are asked about without end
  const w = world({ hash: "#!/friend-requests", ids: [] }), all = Array.from({ length: 26 }, (_, i) => i + 1), chips = globalThis.__chips = {}; let dated = 24, asked = 0;
  fakeChrome(); w.ctx.get = (id) => id === "tags.new" || id === "tags.veteran";
  globalThis.__answer = async (url) => { if (/friends\/requests/.test(url)) return { data: asks(all), nextPageCursor: null }; asked++; return { userInsights: all.slice(0, dated).map((i) => ({ targetUser: String(i), profileInsights: [{ accountCreationDateInsight: { accountCreatedDateTime: { seconds: 1200000000 } } }] })) }; };
  const d = (await load("features/home-friends/friends/requests-panel.ts", { stub: PANEL })).openRequests(w.ctx, 9), now = () => [asked, document.querySelector(".small").textContent];
  await soon(now, [1, "26 of 26. Checked 24 of 26 for tags. Couldn't load some tags"]);
  chips["Veteran"].onPress(); await soon(now, [1, "24 of 26. Checked 24 of 26 for tags. Couldn't load some tags"]);
  dated = 26; globalThis.__parts["Check everyone"].onPress(); await soon(now, [2, "26 of 26"]);
  d.close();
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

test("cancel request: a redraw of Pending keeps the button and its open question, and never shows two", async () => {
  // breaks when the control leaves as soon as Pending is out, or a new one comes while the old one is still on its way out
  const w = world(), g = globalThis.__c = {}, timers = new Set(), exits = []; let look;
  w.ctx.get = (id) => id === "friends.cancelRequest"; w.ctx.watch = (_, run) => { look = run; };
  w.ctx.after = (_, run) => { timers.add(run); return () => timers.delete(run); }; w.ctx.place = (el) => () => new Promise((r) => exits.push(() => { el.remove(); r(); }));
  const pending = w.page.el("button", {}, "pending"), head = w.page.el("div", { class: "head" }, w.page.el("button", {}, "message"), pending); w.page.body.append(head); globalThis.__parts = {};
  const m = await load("features/home-friends/profile/actions.feature.ts", { stub: {
    "ui": UI.replace("mount = () => ({", "mount = () => ({ destroy() {},"), "ui/flow.shared": "export const badge = 0, swap = 0;", "ui/toast.shared": "export const toast = 0;", "ui/window.shared": "export const confirm = (o) => { globalThis.__c.signal = o.signal; return new Promise(() => {}); };", "core/net": "export const whoIs = async () => 9;",
    "features/home-friends/profile/header": `export const HEADER = ".head", target = () => 42, labelOf = (n) => n.textContent, nameOf = async () => "Amy";`,
    "features/home-friends/profile/friend-actions": "export const cancelRequest = 0, sendTrust = 0, trustStatus = 0;",
  } });
  const ours = () => document.querySelectorAll("[data-rx=cancel-request]"), end = () => { for (const run of [...timers]) { timers.delete(run); run(); } };
  await m.start(w.ctx); const [first] = ours(); assert.ok(first);
  void globalThis.__parts["Cancel request"].onPress(); await later(5);
  pending.remove(); look(); head.append(pending); look(); end();
  assert.deepEqual([ours().length, ours()[0] === first, pending.nextElementSibling === first, g.signal.aborted], [1, true, true, false]);
  pending.remove(); look(); end(); assert.equal(g.signal.aborted, true, "really gone");
  head.append(pending); look(); assert.equal(ours().length, 1, "the old one is still leaving");
  exits[0](); await later(5); assert.equal(ours().length, 1); assert.notEqual(ours()[0], first);
});

/** The trusted friend button on 42's profile, by hand: `answers` are the status reads still open, `yes` closes the question, `sent` ends the sending. */
async function trusted() { // both settings on: with the last one off core would end the run
  const w = world(), on = new Set(["friends.cancelRequest", "friends.trusted"]), g = globalThis.__t = { answers: [], sends: [], said: [], user: 42 }; let flip;
  w.ctx.get = (id) => on.has(id); w.ctx.watch = (_, run) => { flip = run; };
  globalThis.__parts = {};
  w.page.body.append(w.page.el("div", { class: "head" }, w.page.el("button", {}, "message")));
  const m = await load("features/home-friends/profile/actions.feature.ts", { stub: {
    "ui": UI.replace("mount = () => ({", "mount = () => ({ destroy() {},"), "ui/flow.shared": "export const badge = (t) => { const e = document.createElement('b'); e.textContent = t; return e; }, swap = (box, next) => box.replaceChildren(next);", "ui/icons": "export const iCheck = '';", "core/privacy": "export const hides = () => false;",
    "ui/toast.shared": "export const toast = (o) => { globalThis.__t.said.push(o.text); };", "ui/window.shared": "export const confirm = () => new Promise((r) => { globalThis.__t.yes = () => r(true); });", "core/net": "export const whoIs = async () => 9;",
    "features/home-friends/profile/header": `export const HEADER = ".head", target = () => globalThis.__t.user, labelOf = (n) => n.textContent, nameOf = async () => "Amy";`,
    "features/home-friends/data/outcome": "export class NotDone extends Error { unclear = true; }",
    "features/home-friends/profile/friend-actions": "import { NotDone } from './features/home-friends/data/outcome'; const wait = (list) => new Promise((ok, no) => list.push({ ok, lost: () => no(new NotDone('?')) })); export const cancelRequest = 0, sendTrust = () => wait(globalThis.__t.sends), trustStatus = () => wait(globalThis.__t.answers);",
  } });
  await m.start(w.ctx); await later(5);
  return { g, set(yes) { on[yes ? "add" : "delete"]("friends.trusted"); flip(); }, text: () => globalThis.__box.textContent, async press(name) { void globalThis.__parts[name].onPress(); await later(5); } };
}
test("trusted friend: a Yes after the setting went off or the person changed sends nothing, and says so", async () => {
  for (const change of [(t) => t.set(false), (t) => { t.g.user = 43; }]) {
    const t = await trusted(); t.g.answers[0].ok("Friends"); await later(5);
    await t.press("Add trusted friend"); change(t); t.g.yes(); await later(5);
    assert.equal(t.g.sends.length, 0); assert.match(t.g.said.join(), /Nothing was changed/);
  }
});
test("trusted friend: an older status never replaces the result of an action, and nothing is sent after an unclear one", async () => {
  const t = await trusted(); t.g.answers[0].ok("Friends"); await later(5);
  await t.press("Add trusted friend"); t.g.yes(); await later(5); assert.equal(t.g.sends.length, 1);
  t.set(false); t.set(true); await later(5); assert.equal(t.g.answers.length, 2, "read again when it is back");
  t.g.sends[0].ok("sent"); await later(5); assert.match(t.text(), /request sent/);
  t.g.answers[1].ok("Friends"); await later(5); assert.match(t.text(), /request sent/, "the late answer");
  const u = await trusted(); u.g.answers[0].ok("TrustedFriends"); await later(5);
  await u.press("Remove"); u.g.yes(); await later(5); u.g.sends[0].lost(); await later(5);
  await u.press("Remove"); u.g.yes(); await later(5); assert.equal(u.g.sends.length, 1, "locked"); assert.match(u.g.said.join(), /may have worked/);
});
