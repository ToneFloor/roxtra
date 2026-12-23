// The age group and the voice notice: asked once for the tab, as 0.8.0 did, and never kept when the page does not say whose answer it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeRoblox, load } from "../kit.mjs";

const AGE = "https://users.roblox.com/v1/users/authenticated/age-bracket", WHO = "https://users.roblox.com/v1/users/authenticated";
/** Each call is a new page of the same tab: fresh code, the same sessionStorage. */
async function tab() {
  const data = new Map();
  globalThis.sessionStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, String(v)), removeItem: (k) => void data.delete(k) };
  const page = async (user) => {
    globalThis.document = { hidden: false, addEventListener() {}, querySelector: (s) => user && s === 'meta[name="user-data"]' ? { dataset: { userid: String(user) } } : null };
    const { fact } = await load("features/look/nav/fact.ts");
    return fact(new AbortController(), AGE, (raw) => raw.ageBracket);
  };
  return { data, page };
}
const roblox = (answer) => { const asked = fakeRoblox((q) => q.url === WHO ? { json: { id: 7 } } : answer); return () => asked.filter((q) => q.url === AGE).length; };

test("the next page of the tab does not ask again; another account does", async () => {
  const count = roblox({ json: { ageBracket: 1 } }), { page } = await tab();
  assert.equal(await page(7), 1); assert.equal(await page(7), 1);
  assert.equal(count(), 1);
  await page(8);
  assert.equal(count(), 2, "the answer of account 7 is not account 8's");
});
test("a page that does not say who is signed in leaves nothing behind", async () => {
  const count = roblox({ json: { ageBracket: 1 } }), { data, page } = await tab();
  assert.equal(await page(null), 1); await page(null);
  assert.equal(count(), 2);
  assert.equal(data.size, 0);
});
const real = globalThis.setTimeout;
const quick = (t) => { globalThis.setTimeout = (f, ms, ...a) => real(f, ms >= 15_000 ? 30 : ms, ...a); t.after(() => { globalThis.setTimeout = real; }); };
test("no answer three times: null, and not kept", async (t) => {
  quick(t); const count = roblox({ status: 500 }), { data, page } = await tab();
  assert.equal(await page(7), null);
  assert.equal(count(), 6, "three rounds; the core itself asks twice on a 500"); assert.equal(data.size, 0);
});
test("a failed read does not leave the fact out: it is asked again", async (t) => {
  quick(t); let n = 0;
  fakeRoblox(() => n++ > 1 ? { /* the core's own second try fails too */ json: { ageBracket: 1 } } : { status: 500 }); const { page } = await tab();
  assert.equal(await page(7), 1);
});
test("Roblox says no: not asked again", async (t) => {
  quick(t); const count = roblox({ status: 403 }), { page } = await tab();
  assert.equal(await page(7), null); assert.equal(count(), 1);
});
