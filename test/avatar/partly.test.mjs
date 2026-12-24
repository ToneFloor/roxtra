// Quick outfits, when Roblox takes the first half of a change and refuses the second. Breaks if the user reads "not accepted" while part of it is on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

const HEX = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [k + "Color3", "#111111"]));
const RAW = { playerAvatarType: "R15", assets: [], bodyColor3s: HEX, scales: { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 } };
/** Wears an R6 outfit from the Quick outfits window. `reads`: how often the avatar can be read; `back`: the answer to "Go back?"; `leave`: the feature ends while the first request is
 *  on its way; `shut`: the window is closed while the avatar is "read", or right after the "yes". Gives what the window says. */
async function wear({ reads = Infinity, back = false, refuseFrom = 2, no = 400, leave = false, shut = "" }) {
  fakeChrome(); chrome.runtime.sendMessage = async () => ({ ok: true, value: true }); // the worker gives us the turn
  const page = fakePage("https://www.roblox.com/games/5/x"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const now = structuredClone(RAW), asked = [], told = globalThis.told = [], end = new AbortController(); let writes = 0, close = () => {};
  fakeRoblox((q) => {
    if (q.url.endsWith("/users/authenticated")) return { json: { id: 10 } };
    if (q.method === "GET" && shut === "read" && !q.url.includes("/outfits?")) close();
    if (q.method === "GET") return q.url.includes("/outfits?") ? { json: { data: [{ id: 3, name: "Old me" }] } } : reads-- > 0 ? { json: now } : { status: 500 };
    if (++writes === 1 && leave) end.abort();
    if (writes >= refuseFrom) return { status: no, json: { errors: [{ message: "No" }] } };
    if (q.body.playerAvatarType) now.playerAvatarType = q.body.playerAvatarType === 1 ? "R6" : "R15";
    return { json: { success: true } };
  });
  globalThis.answer = (o) => { asked.push(o.title); if (shut === "yes") close(); return o.title === "Only part of it worked" ? back : true; };
  const { pickOutfit, cards, windows } = await load(null, { code: `export { pickOutfit } from "./features/games/outfits"; export { cards } from "./ui/flow.shared"; export { windows } from "./ui/window.shared";`, stub: {
    "ui": `export const button = () => ({ el: document.createElement("button"), set() {} }); export const icon = () => document.createElement("i"); export const mount = null, mask = null, enter = null, isStill = null;`,
    "ui/flow.shared": `export const cards = []; export const card = (o) => { cards.push(o); return document.createElement("i"); }; export const skeleton = () => null, emptyState = () => null, noMatch = () => null, failed = () => null, reorder = null, waitText = () => "", swap = async () => {};`,
    "ui/list.shared": `export const list = (o) => ({ el: document.createElement("i"), items: (l) => l.forEach(o.row) });`,
    "ui/window.shared": `export const windows = []; export const openDialog = (o) => { windows.push(o); return { close() {} }; }; export const confirm = async (o) => globalThis.answer(o);`,
    "ui/toast.shared": "export const copy = null, toast = (o) => { told.push(o.text); };",
    "features/avatar/pieces/reads": `import { readAvatar } from "./features/avatar/look/read"; export const worn = null; export const outfit = async () => ({ name: "Old me", look: { ...readAvatar(${JSON.stringify(RAW)}), type: "R6" } });`,
  } });
  const ctx = { signal: end.signal, page: { path: "/games/5/x" }, undo() {} };
  pickOutfit(ctx, 10); await later(50); close = windows[0].onClose;
  cards[0].onPress(); await later(200);
  for (let i = 0; i < 90 && /…$/.test(windows[0].body[0].textContent); i++) await later(100); // a read that fails is asked again first
  return { says: windows[0].body[0].textContent, type: now.playerAvatarType, asked, writes, told };
}

test("part of it is on, and going back can't be offered: says so", async () => {
  const r = await wear({ reads: 3 }); // the question, the check before the send, the look after it
  assert.equal(r.type, "R6"); assert.equal(r.asked.length, 1);
  assert.match(r.says, /^Only part of it worked\. /);
});
test("the last answer is lost and nobody can look: no claim that it is only part", async () => {
  const r = await wear({ reads: 2, no: 500 }); assert.match(r.says, /^Maybe all of it is on: /);
});
test("part of it is on, and the user leaves it so: says so", async () => {
  const r = await wear({ back: false });
  assert.equal(r.type, "R6"); assert.equal(r.asked.at(-1), "Only part of it worked");
  assert.match(r.says, /^Only part of it worked\. /);
});
test("part of it is on, and going back is refused too: says so", async () => {
  const r = await wear({ back: true });
  assert.equal(r.type, "R6"); assert.match(r.says, /^Only part of it worked, and going back did not\. /);
});
test("left while the first request is on its way: the other three still go out, and a no in the middle is still said and asked about", async () => { // breaks if the rest is called off: half an outfit stays on
  const all = await wear({ refuseFrom: 99, leave: true }); assert.equal(all.writes, 4); assert.doesNotMatch(all.says, /part/i); assert.deepEqual(all.told, [all.says], "nobody sees the window any more: a message says it");
  const half = await wear({ leave: true, back: true }); assert.equal(half.asked.at(-1), "Only part of it worked"); assert.equal(half.writes, 3, "two of the outfit, one of the way back"); assert.match(half.says, /^Only part of it worked, and going back did not\. /);
});
test("the panel is closed by then: how it ended comes as a message of its own", async () => { // breaks if it is only written into the closed panel
  const page = fakePage(), told = globalThis.told = [], end = new AbortController(); page.body.constructor.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.append(...k); };
  const { reporter } = await load("features/avatar/classic/advancedPanel.shared.ts", { stub: { "ui/toast.shared": "export const copy = null, toast = (o) => { told.push(o); };" } }), { say } = reporter({ signal: end.signal, after: () => () => {} });
  say("You wear \"Red\".", "good"); await later(20); assert.deepEqual(told, []);
  end.abort(); say(""); say("Only part of it worked.", "bad"); await later(20); assert.deepEqual(told, [{ text: "Only part of it worked.", kind: "bad" }]);
});
test("the window is closed: while it still reads, no question comes; right after the yes, the outfit is worn all the same", async () => { // breaks if the question belongs to the page, or the change to the window
  const no = await wear({ refuseFrom: 99, shut: "read" }); assert.deepEqual([no.asked, no.writes, no.told], [[], 0, []]);
  const yes = await wear({ refuseFrom: 99, shut: "yes" }); assert.deepEqual([yes.type, yes.writes, yes.told], ["R6", 4, ['You wear "Old me" now.']]);
});
test("nothing went through: only the reason; all of it: done", async () => {
  const no = await wear({ refuseFrom: 1 }); assert.equal(no.type, "R15"); assert.deepEqual(no.told, [], "the window says it"); assert.doesNotMatch(no.says, /part/i); assert.ok(no.says);
  assert.equal((await wear({ refuseFrom: 99 })).type, "R6");
});
