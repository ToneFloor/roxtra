// Quick outfits, when Roblox takes the first half of a change and refuses the second. Breaks if the user reads "not accepted" while part of it is on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

const HEX = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [k + "Color3", "#111111"]));
const RAW = { playerAvatarType: "R15", assets: [], bodyColor3s: HEX, scales: { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 } };
/** Wears an R6 outfit from the Quick outfits window. `reads`: how often the avatar can be read; `back`: the answer to "Go back?". Gives what the window says. */
async function wear({ reads = Infinity, back = false, refuseFrom = 2 }) {
  fakeChrome(); chrome.runtime.sendMessage = async () => ({ ok: true, value: true }); // the worker gives us the turn
  const page = fakePage("https://www.roblox.com/games/5/x"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const now = structuredClone(RAW), asked = []; let writes = 0;
  fakeRoblox((q) => {
    if (q.url.endsWith("/users/authenticated")) return { json: { id: 10 } };
    if (q.method === "GET") return q.url.includes("/outfits?") ? { json: { data: [{ id: 3, name: "Old me" }] } } : reads-- > 0 ? { json: now } : { status: 500 };
    if (++writes >= refuseFrom) return { status: 400, json: { errors: [{ message: "No" }] } };
    if (q.body.playerAvatarType) now.playerAvatarType = q.body.playerAvatarType === 1 ? "R6" : "R15";
    return { json: { success: true } };
  });
  globalThis.answer = (o) => { asked.push(o.title); return o.title === "Only part of it worked" ? back : true; };
  const { pickOutfit, cards, windows } = await load(null, { code: `export { pickOutfit } from "./features/games/outfits"; export { cards } from "./ui/flow.shared"; export { windows } from "./ui/window.shared";`, stub: {
    "ui": `export const button = () => ({ el: document.createElement("button"), set() {} }); export const icon = () => document.createElement("i"); export const mount = null, mask = null, enter = null, isStill = null;`,
    "ui/flow.shared": `export const cards = []; export const card = (o) => { cards.push(o); return document.createElement("i"); }; export const skeleton = () => null, emptyState = () => null, failed = () => null, reorder = null, waitText = () => "", swap = async () => {};`,
    "ui/list.shared": `export const list = (o) => ({ el: document.createElement("i"), items: (l) => l.forEach(o.row) });`,
    "ui/window.shared": `export const windows = []; export const openDialog = (o) => { windows.push(o); return {}; }; export const confirm = async (o) => globalThis.answer(o);`,
    "features/avatar/pieces/reads": `import { readAvatar } from "./features/avatar/look/read"; export const worn = null; export const outfit = async () => ({ name: "Old me", look: { ...readAvatar(${JSON.stringify(RAW)}), type: "R6" } });`,
  } });
  const ctx = { signal: new AbortController().signal, page: { path: "/games/5/x" }, undo() {} };
  pickOutfit(ctx, 10); await later(50);
  cards[0].onPress(); await later(200);
  for (let i = 0; i < 90 && /…$/.test(windows[0].body[0].textContent); i++) await later(100); // a read that fails is asked again first
  return { says: windows[0].body[0].textContent, type: now.playerAvatarType, asked };
}

test("part of it is on, and going back can't be offered: says so", async () => {
  const r = await wear({ reads: 3 }); // the question, the check before the send, the look after it
  assert.equal(r.type, "R6"); assert.equal(r.asked.length, 1);
  assert.match(r.says, /^Only part of it worked\. /);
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
test("nothing went through: only the reason; all of it: done", async () => {
  const no = await wear({ refuseFrom: 1 }); assert.equal(no.type, "R15"); assert.doesNotMatch(no.says, /part/i); assert.ok(no.says);
  assert.equal((await wear({ refuseFrom: 99 })).type, "R6");
});
