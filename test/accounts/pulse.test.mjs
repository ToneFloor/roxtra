// "Appear as In Studio", the page's side. Breaks if: Studio is sent while you play, while it can't be known whether you do, or from a tab nobody sees.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

const signedIn = () => { const page = fakePage(), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user); };
/** What the page sent, with this answer about your own status. `then`: what happens after the first look, with the way to come back to the page. */
async function pulses(status, then = () => {}) {
  fakeChrome(); chrome.runtime.sendMessage = async () => ({ ok: true, value: "studio" });
  signedIn(); let back;
  const sent = fakeRoblox((q) => q.url.endsWith("/users/authenticated") ? { json: { id: 10 } } : q.url.includes("/presence/users") ? status() : { json: {} });
  const { start } = await load("features/accounts/presence.feature.ts"), life = new AbortController();
  start({ signal: life.signal, get: () => true, watch() {}, on() {}, back(_, run) { back = run; }, undo() {}, every: () => () => {} });
  await later(250); then(back); await later(100); life.abort();
  assert.ok(sent.some((q) => q.url.includes("/presence/users")), "it looked first");
  return sent.filter((q) => q.url.endsWith("/pulse")).length;
}
const as = (userPresenceType) => ({ json: { userPresences: [{ userId: 10, userPresenceType }] } });

/** What the user reads after a yes (or no) to the question about `mode`, when the worker then answers this. */
async function told(answer, yes = true, mode = "offline") {
  fakeChrome(); const answers = ["ask", answer]; chrome.runtime.sendMessage = async () => ({ ok: true, value: answers.shift() });
  signedIn(); fakeRoblox(() => ({ status: 400 })); const said = globalThis.__said = [], life = new AbortController(); globalThis.__yes = yes;
  const { start } = await load("features/accounts/presence.feature.ts", { stub: { "ui/window.shared": "export const confirm = async () => globalThis.__yes;", "ui/toast.shared": "export const toast = (t) => { globalThis.__said.push(t); };" } });
  start({ signal: life.signal, get: (id) => id === `presence.${mode}`, watch() {}, on() {}, back() {}, undo() {}, every: () => () => {} });
  await later(50); life.abort();
  assert.deepEqual(answers, [], "asked, and the answer was passed on");
  return said;
}
test("a yes that did not work is said, not only one that did", async () => {
  assert.deepEqual((await told("offline")).map((t) => t.kind), ["good"]);
  for (const answer of [null, "ask"]) { const said = await told(answer); assert.deepEqual(said.map((t) => t.kind), ["bad"]); assert.match(said[0].text, /still see you online/); }
});
test("a Not now after a yes in another tab: it stays on, and that is said", async () => { // breaks if the user goes on believing that it is off
  for (const [mode, name] of [["offline", "Appear offline"], ["studio", "Appear as In Studio"]]) assert.deepEqual((await told(mode, false, mode)).map((t) => t.text), [`${name} is already on: you said yes in another tab. Switch it off in ROXTRA's settings.`]);
  assert.deepEqual(await told(null, false), []);
});

/** The answers the worker gets when the open question "Appear offline?" ends like this. `worker(x)`: what it says from now on to a page that only asks; undefined: it doesn't answer. */
async function answers(at, how) {
  fakeChrome(); const heard = [], life = new AbortController(); let now = "ask", back; globalThis.__said = [];
  chrome.runtime.sendMessage = async ({ data }) => { heard.push(data.said); return now === undefined ? now : { ok: true, value: data.said ? null : now }; };
  signedIn(); location.href = at;
  // closes by itself when the real one does
  const { start } = await load("features/accounts/presence.feature.ts", { stub: { "ui/toast.shared": "export const toast = (t) => { globalThis.__said.push(t); };", "ui/window.shared": `import { elsewhere } from "./core/pages";
    export const confirm = ({ signal }) => new Promise((ok) => { globalThis.__press = ok; signal.addEventListener("abort", () => ok(false)); navigation.addEventListener("currententrychange", (e) => { if (elsewhere(e)) ok(false); }); });` } });
  start({ signal: life.signal, get: (id) => id === "presence.offline", watch() {}, on: (target, type, run) => target.addEventListener(type, run), back(_, run) { back = run; }, undo() {}, every: () => () => {} });
  await later(50);
  await how({ back: () => back(), press: (yes) => globalThis.__press(yes), worker(x) { now = x; }, go(to, navigationType) { const from = { url: location.href }; location.href = new URL(to, from.url).href; navigation.dispatchEvent(Object.assign(new Event("currententrychange"), { from, navigationType })); } });
  await later(50); life.abort();
  return heard.filter(Boolean).map((said) => said.yes);
}
test("the page moved on under the question: no answer, asked again. A real \"Not now\" is one", async () => {
  const store = "https://www.roblox.com/communities/5/x#!/store";
  assert.deepEqual(await answers(store, ({ go }) => go("#!/about", "traverse")), [], "Back to another tab, on the same path");
  assert.deepEqual(await answers(store, ({ go }) => go("/home", "push")), [], "another page");
  assert.deepEqual(await answers(store, async ({ go, back, press }) => { go("#!/about", "traverse"); await later(20); back(); await later(50); press(false); }), [false], "asked again, and that Not now counts");
  assert.deepEqual(await answers("https://www.roblox.com/games/1", ({ go, press }) => { go("/games/1/Name", "replace"); press(false); }), [false], "Roblox only tidied its address: the question stayed open");
  assert.deepEqual(await answers(store, ({ press }) => press(false)), [false]);
  assert.deepEqual(await answers(store, ({ press }) => press(true)), [true]);
});
test("answered in another tab: the question here closes on the way back to this one, and that is no answer. After a yes it says that it is on: the click on Not now that brought you here finds nothing left to press. One that still stands stays", async () => {
  const back = async (now) => [await answers("https://www.roblox.com/home", async ({ worker, back, press }) => { worker(now); back(); await later(50); worker("ask"); press(false); }), globalThis.__said.length];
  assert.deepEqual(await back("offline"), [[], 1], "a yes there"); assert.deepEqual(await back(null), [[], 0], "a Not now there");
  assert.deepEqual(await back("ask"), [[false], 0], "nobody answered yet: this Not now counts"); assert.deepEqual(await back(undefined), [[false], 0], "no word from the worker ends nothing");
});

test("online: sent; playing: not", async () => { assert.equal(await pulses(() => as(1)), 1); assert.equal(await pulses(() => as(2)), 0); });
test("your status can't be read, or is not in the answer: you may be playing, so nothing is sent", async () => {
  assert.equal(await pulses(() => ({ status: 400 })), 0); assert.equal(await pulses(() => ({ json: { userPresences: [] } })), 0);
});
test("back from the game you just started: the signal keeps its rhythm", async () => { // breaks if every return sends one more: what it knows about you can be 20 s old, from before the game
  assert.equal(await pulses(() => as(1), (back) => back()), 1);
});
test("the tab was hidden while it looked: nothing is sent", async () => { assert.equal(await pulses(() => { document.hidden = true; return as(1); }), 0); });
