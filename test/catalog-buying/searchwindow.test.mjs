// Power Search's window without a browser: nothing of another account, a lost answer is not "nothing", a source that is off says so, "> clear" always.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

const page = fakePage("https://www.roblox.com/charts"), El = globalThis.HTMLElement.prototype;
El.insertBefore = function (el, at) { this.put(at ? this.kids.indexOf(at) : this.kids.length, el); };
El.focus = El.select = () => {};
const T = globalThis.T = { me: 10, ask: async () => [], asked: [], saved: [] };
const row = (group, key, title) => ({ group, key, title, kind: "game", score: 50, href: `/games/${key}/x` });
const { open } = await load("features/catalog-buying/search/window.ts", { stub: {
  "ui": `import { h } from "./core/dom"; export const button = (o) => { const el = h("button", null, o.label); el.press = o.onPress; return { el, set() {} }; }, glide = () => {}, icon = () => h("i"), mask = (el, part) => (el.setAttribute("data-mask", part), el), oops = () => { T.oops = true; };`,
  "ui/toast.shared": "export const copy = async () => true, undoable = (_, undo) => { T.undo = undo; };",
  "ui/flow.shared": `import { h } from "./core/dom"; export const failed = (what, e, retry) => { T.retry = retry; return h("p", null, "FAILED " + what); }, noMatch = () => h("p", null, "NOMATCH"), reorder = async (_, run) => (run(), true);`,
  "ui/window.shared": `export const confirm = async () => false, openDialog = (o) => { const el = document.createElement("dialog"); el.append(o.body); document.body.append(el); const close = () => { el.remove(); o.onClose(); }; T.close = close; return { el, close }; };`,
  "core/lookups": "export const thumb = async () => null, id = (v) => Number.isSafeInteger(v) && v > 0 ? v : null;", "core/net": "export const viewer = () => T.me;",
  "features/discover-chat/public": "export const bookmarkedGames = async () => [{ universeId: T.me, placeId: T.me, name: `Saved by ${T.me}` }];", "features/foundation/public": "export const openPage = null;", "features/items/public": "export const readRecent = async () => [];",
  "features/catalog-buying/search/history": "export const readHistory = async () => [], historyResults = () => [], changeHistory = async (uid, c) => (T.saved.push([uid, c]), []);",
  "features/catalog-buying/search/sources": "export class Limited extends Error {} export class NeedLogin extends Error {} export const KEEP = 300_000, ask = (_, s, p) => (T.asked.push(s), T.ask(s, p));",
} });
const start = async (text, off = []) => {
  const stop = new AbortController(), timers = [];
  Object.assign(T, { me: 10, asked: [], saved: [] });
  open({ signal: stop.signal, get: (id) => !off.includes(id), after: (ms, run) => { const t = { ms, run }; timers.push(t); return () => { t.off = true; }; } }, text);
  const w = {
    /** Lets the newest timer of this length go off. */
    async tick(ms) { const t = timers.findLast((x) => x.ms === ms && !x.off); assert.ok(t, `a timer of ${ms} ms`); t.off = true; t.run(); await page.calm(); },
    has: (ms) => timers.some((x) => x.ms === ms && !x.off), pause: () => w.tick(Math.min(...timers.filter((x) => !x.off).map((x) => x.ms))),
    text: () => page.body.querySelector("#rx-ps-list").textContent, said: () => page.body.querySelector(".rx-ps-status").textContent,
    rows: () => page.body.querySelectorAll(".rx-ps-row"), links: () => page.body.querySelectorAll(".rx-ps-t").map((a) => a.getAttribute("href")),
    async type(t) { const i = page.body.querySelector(".rx-ps-in"); i.value = t; i.dispatchEvent(new Event("input")); await page.calm(); },
  };
  await page.calm(); return w;
};

test("another account: its page, never the one before, and nothing private stays", async () => {
  let w = await start("my profile"); assert.ok(w.links().includes("/users/10/profile"));
  T.me = 11; const went = location.href;
  w.rows().find((r) => /^My profile/.test(r.textContent)).dispatchEvent(new Event("click")); await page.calm();
  assert.equal(location.href, went, "a row of the account before opens nothing"); assert.deepEqual(T.saved, []);
  assert.ok(w.links().includes("/users/11/profile") && !w.links().includes("/users/10/profile"));
  await w.type(""); assert.match(w.text(), /Saved by 11/); assert.doesNotMatch(w.text(), /Saved by 10/); assert.equal(w.rows()[0].children[1].getAttribute("data-mask"), "roxtra");
  T.me = null; await w.type("saved"); assert.doesNotMatch(w.text(), /Saved by/); T.close();
});
test("a lost answer is not 'nothing matches', and only what was lost is asked again", async () => {
  T.ask = async (s) => { if (s === "games") throw new Error("lost"); return []; };
  let w = await start("zzqqa"); await w.pause(); assert.match(w.text(), /FAILED/); assert.doesNotMatch(w.text(), /NOMATCH/); assert.match(w.said(), /^Couldn't.*Games/);
  T.asked = []; T.ask = async () => []; T.retry(); await page.calm(); assert.deepEqual(T.asked, ["games"]); assert.match(w.text(), /NOMATCH/); T.close();
  T.ask = async (s) => { if (s === "games") throw new Error("lost"); return s === "users" ? [row("users", "1", "Somebody")] : []; };
  w = await start("zzqqb"); await w.pause(); assert.match(w.text(), /Somebody/); assert.doesNotMatch(w.text(), /FAILED/);
  for (const ms of [15_000, 60_000]) { T.asked = []; await w.tick(ms); assert.deepEqual(T.asked, ["games"]); }
  assert.ok(!w.has(15_000) && !w.has(60_000), "not for ever"); T.close();
});
test("whatever error comes first, what may pass is asked again by itself, a clear no only by the button", async () => {
  const no = Object.assign(new Error("no"), { status: 403 }), busy = Object.assign(new Error("busy"), { status: 503 });
  for (const [refused, others] of [["users", ["games", "items", "groups"]], ["groups", ["users", "games", "items"]]]) {
    T.ask = async (s) => { throw s === refused ? no : busy; };
    const w = await start("zz"); await w.pause(); assert.match(w.text(), /FAILED/);
    T.asked = []; await w.tick(15_000); assert.deepEqual(T.asked.sort(), [...others].sort());
    T.asked = []; T.retry(); await page.calm(); assert.equal(T.asked.length, 4); assert.ok(w.has(15_000), "a press starts the waits anew"); T.close();
  }
  T.ask = async () => { throw no; }; const w = await start("zz"); await w.pause(); assert.match(w.text(), /FAILED/); assert.ok(!w.has(15_000)); T.close();
});
test("Tab reaches 'Try again' below rows of this device, and goes back to the box", async () => {
  T.ask = async () => { throw Object.assign(new Error("busy"), { status: 503 }); };
  const w = await start("my"); await w.type("trades"); await w.pause(); assert.match(w.text(), /FAILED/); assert.ok(w.rows().length);
  const box = page.body.querySelector(".rx-ps-in"), end = page.body.querySelector(".end"), retry = document.createElement("button"); end.append(retry); // the stand-in of `failed` has none
  let at = box; box.focus = () => { at = box; }; retry.focus = () => { at = retry; };
  const tab = (shiftKey = false) => { const e = Object.assign(new Event("keydown", { cancelable: true }), { key: "Tab", shiftKey }), path = [at, page.body.querySelector("dialog")]; e.composedPath = () => path; dispatchEvent(e); };
  const chosen = () => w.rows().findIndex((r) => r.getAttribute("aria-selected") === "true");
  tab(); assert.equal(at, retry); tab(); assert.equal(at, box); assert.equal(chosen(), 0);
  tab(true); assert.equal(at, retry); tab(true); assert.equal(at, box); T.close();
});
test("an answer for an older text changes nothing", async () => {
  const wait = {}; T.ask = (s, p) => new Promise((ok) => { wait[p.text] = ok; });
  const w = await start("#older"); await w.pause(); await w.type("#newer"); await w.pause();
  wait.newer([row("games", "2", "New one")]); await page.calm(); wait.older([row("games", "1", "Old one")]); await page.calm();
  assert.match(w.text(), /New one/); assert.doesNotMatch(w.text(), /Old one/); T.close();
});
test("a source that is off says so and asks nothing; '> clear' is there with the pages off", async () => {
  let w = await start("#zzqq", ["search.games"]); assert.match(w.text(), /switched off/); assert.doesNotMatch(w.text(), /NOMATCH/); assert.deepEqual(T.asked, []); T.close();
  w = await start(">clear", ["search.local"]); assert.match(w.rows()[0].textContent, /^Clear/); assert.equal(w.rows().length, 1);
  await w.type(">trades"); assert.equal(w.rows().length, 0); T.close();
});
test("opening in this tab closes the window at once and then leaves; the rest of that key press stays away from the page; New tab leaves it open", async () => {
  T.ask = async (s) => (s === "games" ? [row("games", "7", "Some game")] : []);
  const went = [], tabs = []; location.assign = (url) => went.push(url); globalThis.open = (url) => tabs.push(url);
  const key = (type, repeat) => { const e = Object.assign(new Event(type, { cancelable: true }), { key: "Enter", repeat }); e.composedPath = () => [T.at, page.body.querySelector("dialog")]; return e; };
  const w = await start("#some game"); await w.pause();
  w.rows()[0].querySelectorAll("button").find((b) => b.textContent === "New tab").press({}); await page.calm();
  assert.deepEqual([tabs, went], [["https://www.roblox.com/games/7/x"], []]); assert.ok(page.body.querySelector("dialog"));
  T.at = page.body.querySelector(".rx-ps-in"); dispatchEvent(key("keydown", false));
  assert.equal(page.body.querySelector("dialog"), null, "closed before the address is there");
  const held = key("keydown", true); dispatchEvent(held); assert.ok(held.defaultPrevented, "a held Enter would press the button that has the focus again");
  dispatchEvent(key("keyup", false)); const next = key("keydown", false); dispatchEvent(next); assert.ok(!next.defaultPrevented);
  await new Promise((r) => setTimeout(r, 600)); assert.deepEqual(went, ["https://www.roblox.com/games/7/x"]);
});
