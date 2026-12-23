// Our script on /my/avatar. Breaks if: Roblox's editor stays hidden after a failure, after 30 seconds of silence, without a login or when switched off; the
// one-time code is sent anywhere but to our own page; or a message that is not from our frame is believed.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later } from "../kit.mjs";
import { loadPage } from "./frame.mjs";

const OWN = "chrome-extension://roxtra-test";
async function world({ address = "https://www.roblox.com/my/avatar", login = "10", answer = async () => true, session = {}, stubs = {} } = {}) {
  const page = fakePage(address), sent = [], posts = [], notes = [], stop = new AbortController(), timers = [], undo = [], w = { reloads: 0, session, sent, posts, notes, timers };
  const proto = Object.getPrototypeOf(document.createElement("div")).constructor.prototype;
  proto.attachShadow = function () { const root = document.createElement("div"); w.root = root; return root; };
  proto.toggleAttribute ??= function (k, on) { if (on) this.setAttribute(k, ""); else this.removeAttribute(k); };
  proto.getBoundingClientRect ??= () => ({ x: 0, y: 0, top: 0 }); globalThis.scrollY = 0; // no layout here: how high the frame is, gate.browser.mjs looks at
  const camel = (k) => "data-" + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  for (const [k, d] of Object.entries({ src: { get() { return this.getAttribute("src") ?? ""; }, set(v) { this.setAttribute("src", v); } }, classList: { get() { const l = (this.getAttribute("class") ?? "").split(/\s+/); return { contains: (c) => l.includes(c) }; } },
    dataset: { get() { return new Proxy({}, { get: (_, n) => this.getAttribute(camel(n)) ?? undefined, set: (_, n, v) => { this.setAttribute(camel(n), v); return true; } }); } } })) if (!(k in proto)) Object.defineProperty(proto, k, { ...d, configurable: true });
  if (login !== null) { const m = document.createElement("meta"); m.setAttribute("name", "user-data"); m.setAttribute("data-userid", login); document.body.append(m); }
  document.getElementById = (id) => document.querySelector(`#${id}`);
  const box = document.createElement("div"); box.setAttribute("id", "avatar-react-container"); document.body.append(box);
  globalThis.sessionStorage = { getItem: (k) => session[k] ?? null, setItem: (k, v) => { session[k] = v; }, removeItem: (k) => { delete session[k]; } };
  Object.defineProperty(location, "reload", { value: () => { w.reloads++; }, configurable: true });
  globalThis.chrome = { runtime: { id: "roxtra-test", getURL: (p) => `${OWN}/${p}`.replace("//avatar", "/avatar"), sendMessage: async (m) => { sent.push(m); return { ok: true, value: await answer(m) }; } } };
  globalThis.__notes = notes;
  const heard = [];
  w.say = (data, over = {}) => { for (const f of heard) f({ data, source: w.frame().contentWindow, origin: OWN, ...over }); };
  w.frame = () => w.root?.querySelector("iframe");
  w.hidden = () => document.documentElement.getAttribute("data-rx-avapp") !== null; w.box = () => document.querySelector("#rx-avapp"); w.stop = () => { stop.abort(); for (const f of undo.splice(0)) f(); };
  const ctx = { signal: stop.signal, get: () => true, style() {}, undo: (f) => undo.push(f), find: async (s) => document.querySelector(s), after: (ms, run) => { const t = { ms, run, on: true }; timers.push(t); return () => { t.on = false; }; },
    on: (t, type, run) => { if (type === "message") heard.push(run); else t.addEventListener(type, run); }, place: (el, { at }) => { at()?.insertAdjacentElement("beforebegin", el); undo.push(() => el.remove()); return async () => { el.remove(); }; } };
  const m = await loadPage(`export * from "./features/avatar/editor/host.feature";`, { "./note": "export const note = (c, at, text, again) => { globalThis.__notes.push({ text, again }); };", "./tester": "export const open = async () => {};",
    "../../../core/net": `export const viewer = () => Number(document.querySelector('meta[name="user-data"]')?.getAttribute("data-userid")) || null;`, ...stubs });
  void page; w.threw = await m.start(ctx).then(() => null, (e) => e); await later(5);
  const win = { postMessage: (data, to) => posts.push({ data, to }) }; if (w.frame()) Object.defineProperty(w.frame(), "contentWindow", { value: win, configurable: true });
  w.load = () => w.frame().dispatchEvent(new Event("load"));
  return w;
}
test("the worker knows the code before the frame starts, and only our own page is told", async () => {
  const w = await world(); assert.equal(w.threw, null); assert.equal(w.sent[0].type, "rx-editor-open"); assert.match(w.frame().src, /^chrome-extension:\/\/roxtra-test\/avatar\/page\/index\.html\?t=/);
  w.load(); assert.equal(w.posts.length, 1); assert.equal(w.posts[0].to, OWN); assert.equal(w.posts[0].data.token, w.sent[0].data.token); assert.equal(w.posts[0].data.me, 10); assert.equal(w.hidden(), true);
  assert.ok(!document.documentElement.textContent.includes(w.sent[0].data.token));
});
test("a link with ?avatarHistory is passed on, and nothing else of the address is", async () => {
  const at = async (q) => new URL((await world({ address: `https://www.roblox.com/my/avatar${q}` })).frame().src).searchParams;
  const a = await at("?avatarHistory=5&evil=1"); assert.equal(a.get("avatarHistory"), "1"); assert.equal(a.get("evil"), null);
  for (const q of ["", "?avatarHistory=", "?x=avatarHistory"]) assert.equal((await at(q)).get("avatarHistory"), null, q);
});
test("30 seconds without an answer: Roblox's editor and a line", async () => { const w = await world(), t = w.timers.find((x) => x.ms === 30_000); t.run(); await later(5); assert.equal(w.hidden(), false); assert.equal(w.box(), null); assert.match(w.notes[0].text, /too long/); assert.equal(w.sent.at(-1).type, "rx-editor-close"); });
test("once it is ready the 30 seconds don't matter", async () => { const w = await world(); w.say({ rxEditor: "ready" }); const t = w.timers.find((x) => x.ms === 30_000); assert.equal(t.on, false); t.run(); await later(5); assert.equal(w.hidden(), true); });
test("it fails: Roblox's editor", async () => { const w = await world(); w.say({ rxEditor: "fail", why: "x" }); await later(5); assert.equal(w.hidden(), false); assert.match(w.notes[0].text, /couldn't load/i); });
test("the avatar can't be read: Roblox's editor, one line with the reason, and a way to try again", async () => {
  const w = await world(); w.say({ rxEditor: "ready" }); w.say({ rxEditor: "unread", why: "Roblox did not answer." }); await later(5);
  assert.equal(w.hidden(), false); assert.equal(w.box(), null); assert.equal(w.notes.length, 1); assert.match(w.notes[0].text, /couldn't load your avatar.*Roblox did not answer\.$/); assert.equal(typeof w.notes[0].again, "function"); assert.equal(w.reloads, 0);
});
test("the worker says no: Roblox's editor, and no frame is started", async () => { const w = await world({ answer: async () => false }); assert.equal(w.hidden(), false); assert.equal(w.notes.length, 1); assert.equal(w.posts.length, 0); });
test("the part that opens it can't load: Roblox's editor", async () => { const w = await world({ stubs: { "./seat": "export const open = async () => { throw new Error('no'); }, stay = open;" } }); assert.equal(w.hidden(), false); assert.match(String(w.threw), /no/); });
test("messages from anyone else are not believed", async () => { const w = await world(); w.say({ rxEditor: "roblox" }, { source: globalThis }); w.say({ rxEditor: "roblox" }, { origin: "https://www.roblox.com" }); await later(5); assert.equal(w.hidden(), true); });
test("where a button is: only from a real message, answered with the code; \"covered\" is asked again, or Save would stay dead", async () => {
  const w = await world(), all = [], io = globalThis.IntersectionObserver; w.box().append(w.root); // the stand-in root hangs loose
  globalThis.IntersectionObserver = class { constructor(cb) { this.cb = cb; this.n = 0; all.push(this); } observe() { this.n++; } unobserve() {} disconnect() {} };
  try {
    w.say({ rxEditor: "bar", id: 1, at: [1, 2, 60, 40] }, { isTrusted: false }); w.say({ rxEditor: "bar", id: 1, at: [1, 2, 60] }, { isTrusted: true }); assert.equal(all.length, 0);
    w.say({ rxEditor: "bar", id: 1, at: [1, 2, 60, 40] }, { isTrusted: true }); assert.equal(all.length, 1);
    all[0].cb([{ isIntersecting: true, isVisible: false, intersectionRatio: 1 }]); const { data, to } = w.posts.at(-1); assert.deepEqual(data, { rxEditor: "seen", token: w.sent[0].data.token, id: 1, ok: false }); assert.equal(to, OWN);
    const again = w.timers.at(-1); assert.equal(again.ms, 300); again.run(); assert.equal(all[0].n, 2);
    all[0].cb([{ isIntersecting: true, isVisible: true, intersectionRatio: 1 }]); assert.equal(w.posts.at(-1).data.ok, true); assert.equal(w.timers.at(-1), again, "visible: no more asking");
  } finally { w.stop(); globalThis.IntersectionObserver = io; } // a watched place keeps a clock running
});
test("back to Roblox's editor: at once, or with one reload after a Save", async () => {
  let w = await world(); w.say({ rxEditor: "roblox" }); await later(5); assert.equal(w.hidden(), false); assert.equal(w.reloads, 0); assert.equal(typeof w.notes[0].again, "function");
  w = await world(); w.say({ rxEditor: "saved" }); w.say({ rxEditor: "roblox" }); await later(5); assert.equal(w.reloads, 1);
  w = await world({ session: w.session }); assert.equal(w.hidden(), false, "after the reload Roblox's editor shows"); assert.equal(w.box(), null); assert.equal(w.notes.length, 1); assert.deepEqual(w.session, {});
});
test("no login: Roblox's page stays", async () => { for (const login of [null, "", "0", "x"]) { const w = await world({ login }); assert.equal(w.hidden(), false, String(login)); assert.equal(w.box(), null); assert.equal(w.sent.length, 0); } });
test("the setting goes off: everything is undone and the code is dropped", async () => { const w = await world(); w.stop(); await later(5); assert.equal(w.hidden(), false); assert.equal(w.sent.at(-1).type, "rx-editor-close"); });
