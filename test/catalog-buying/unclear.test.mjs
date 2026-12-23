// "Did this go through?": the answer of a check that runs while the window closes still counts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";

const T = globalThis.T = { toasts: [], buttons: {}, paid: 0 };
globalThis.window ??= new EventTarget();
const stub = {
  "ui": `export const h = () => ({}); export const mask = (x) => x; export const button = (o) => { globalThis.T.buttons[o.label] = o.onPress; return { el: {}, set() {} }; };`,
  "ui/flow.shared": `export const rollingNumber = () => ({}), skeleton = () => ({}), swap = async () => {};`,
  "ui/toast.shared": `export const toast = (o) => { globalThis.T.toasts.push(o.text); };`,
  "ui/window.shared": `export const confirm = async () => false; export const openDialog = (o) => { let open = true; return globalThis.T.dialog = { close() { if (open) { open = false; o.onClose(); } } }; };`,
  "core/format": "export const dateTime = String, robux = (n) => `R$ ${n}`;",
  "core/lookups": `export const thumb = async () => null;`,
  "features/trades-money/public": `export const plusQuote = () => null, plusTier = async () => null;`,
  "features/catalog-buying/public": `export const payments = async () => globalThis.T.gate;`,
};
const m = await load("features/catalog-buying/buy/flow.ts", { stub });
const tick = () => new Promise((r) => setTimeout(r, 5));
const PAY = { name: "Hat", price: 5, at: Date.now() };

async function start(recheck) {
  T.toasts.length = 0;
  T.gate = { check: async () => ({ ok: false, reason: "open", viewer: 10, payment: PAY, message: "" }), recheck, pay: async () => { T.paid++; } };
  const said = m.purchase({ signal: new AbortController().signal, get: () => false }, { kind: "Asset", id: 1 }, () => {});
  await tick();
  return { said };
}

test("closed while it checks: the payment that settles is told to the caller", async () => {
  let answer;
  const { said } = await start(() => new Promise((r) => { answer = r; }));
  T.buttons["Check again"](); await tick(); T.dialog.close(); await tick(); answer("bought");
  assert.equal(await said, "Owned"); assert.match(T.toasts[0], /It went through/); assert.equal(T.paid, 0);
});
test("closed without a check, or with one that finds nothing: not confirmed", async () => {
  const a = await start(async () => "no"); T.dialog.close();
  assert.equal(await a.said, "Not confirmed");
  const b = await start(async () => { throw new Error("lost"); }); T.buttons["Check again"](); T.dialog.close();
  assert.equal(await b.said, "Not confirmed"); assert.equal(T.paid, 0);
});
