// Joining and leaving a beta program. Breaks if: a yes to "Leave A" ends B, joined meanwhile on another device, or a program is left that the question
// did not name, or a list that can't be read counts as "no program".
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

const { beta, buttons, said } = await load(null, { code: `export { beta } from "./features/look/nav/panels"; export { buttons } from "./ui"; export { said } from "./ui/toast.shared";`, stub: {
  "ui": `export const buttons = []; export const button = (o) => { buttons.push(o); return { el: document.createElement("button"), set() {} }; };`,
  "ui/flow.shared": `export const skeleton = () => null, emptyState = () => null, failed = () => null, swap = async () => {};`,
  "ui/float.shared": `export const openPopover = () => ({ el: { isConnected: true } }), openMenu = null;`,
  "ui/toast.shared": `export const said = []; export const toast = (o) => { said.push(o.text); };`,
  "ui/window.shared": `export const confirm = async (o) => globalThis.answer(o);`,
} });
let mine, sent, lists;
beforeEach(async () => {
  fakeChrome(); const page = fakePage(), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  mine = "A"; lists = 0; buttons.length = said.length = 0;
  sent = fakeRoblox((q) => {
    if (q.url.endsWith("/users/authenticated")) return { json: { id: 10 } };
    if (q.method === "POST") { mine = q.body.programId; return { json: {} }; }
    if (q.url.endsWith("/beta-programs")) return { json: { betaPrograms: [{ id: "A" }, { id: "B" }, { id: "C" }] } };
    lists++; return mine === null ? { status: 500 } : { json: { optIn: mine ? { programId: mine } : null } };
  });
  await beta({ signal: new AbortController().signal }, 10, {});
});
const press = async (label, meanwhile = () => {}) => { globalThis.answer = () => { meanwhile(); return true; }; buttons.findLast((b) => b.label === label).onPress(); await later(50); };
const posts = () => sent.filter((q) => q.method === "POST").map((q) => q.body.programId);

test("nothing changed: Leave and Join are sent", async () => {
  await press("Leave"); assert.deepEqual([posts(), said], [[""], ["You left A."]]);
  await press("Join"); assert.deepEqual([posts(), said.at(-1)], [["", "C"], "You joined C."]);
});
for (const label of ["Leave", "Join"]) test(`${label}: another program was joined while the question was open: nothing is sent and the list is read again`, async () => {
  await press(label, () => { mine = "C"; });
  assert.deepEqual([posts(), mine, said, lists], [[], "C", ["Your programs changed meanwhile. Nothing was changed."], 3]);
});
test("the current program can't be read after the yes: nothing is sent", async () => {
  await press("Leave", () => { mine = null; }); await later(800); // the core asks once more first
  assert.deepEqual([posts(), said], [[], ["Your programs can't be read right now. Nothing was changed."]]);
});
