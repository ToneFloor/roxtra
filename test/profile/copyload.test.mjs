// Copy outfit, the asking part. Breaks if an answer that never came counts as "not owned", "not for sale" or "no Robux": then it could be bought.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakeRoblox, load } from "../kit.mjs";

const ITEMS = [{ id: 1, name: "Hat", typeId: 8 }, { id: 2, name: "Shirt", typeId: 11 }, { id: 3, name: "Torso", typeId: 27 }];
const life = () => ({ signal: new AbortController().signal });
const DOWN = { status: 400 }, OUT = { status: 500 };
/** Hat owned, shirt R$ 5, torso only in bundle 9 for R$ 170. `over(url)` may answer instead. */
const world = async (over = () => null) => {
  fakeChrome();
  globalThis.location = { protocol: "chrome-extension:" };
  globalThis.document = { hidden: false, addEventListener() {}, querySelector: (s) => s.includes("user-data") ? { dataset: { userid: "5" } } : s.includes("csrf") ? { dataset: { token: "t" } } : null };
  const asked = fakeRoblox((q) => over(q.url, q) ?? (
    q.url.includes("/is-owned") ? { json: q.url.includes("/Asset/1/") }
      : q.url.includes("/items/details") ? { json: { data: q.body.items.map((i) => i.itemType === "Bundle" ? { id: 9, itemType: "Bundle", name: "Knight", price: 170 } : i.id === 3 ? { id: 3, itemType: "Asset", name: "Torso", isOffSale: true, priceStatus: "Off Sale" } : { id: i.id, itemType: "Asset", name: `Real ${i.id}`, price: 5 }) } }
        : q.url.includes("/bundles") ? { json: { data: [{ id: 9, name: "Knight", bundleType: "BodyParts", items: [{ id: 3, type: "Asset" }] }] } }
          : q.url.includes("/currency") ? { json: { robux: 40 } } : DOWN));
  const L = await load("features/profile/copy/load.ts", { code: `export * from "./features/profile/copy/load"; export { buyPlan } from "./features/profile/copy/lines";` });
  const stages = async (viewer = 5) => { const seen = []; await L.lines(life(), ITEMS, viewer, (l, checking) => seen.push({ checking, l })); return seen; };
  return { ...L, asked, stages, plan: (l) => L.buyPlan(l, new Set(), new Set()).map((x) => `${x.key} ${x.expected}`) };
};

test("prices come first and offer nothing yet; then what is owned, and the bundle", async () => {
  const w = await world(), seen = await w.stages(), end = seen.at(-1);
  assert.deepEqual(seen.map((s) => s.checking), [true, false]);
  assert.deepEqual(seen[0].l.map((l) => l.owned), [null, null, null]);
  assert.deepEqual(w.plan(seen[0].l), [], "nothing can be bought before ownership is known");
  assert.deepEqual(end.l.map((l) => [l.key, l.status]), [["Asset:1", "owned"], ["Asset:2", "onsale"], ["Asset:3", "inbundle"], ["Bundle:9", "onsale"]]);
  assert.deepEqual(w.plan(end.l), ["Asset:2 5", "Bundle:9 170"]);
});
test("ownership that can't be read is unknown, never 'no'", async () => {
  for (const bad of [DOWN, { json: null }, { json: "true" }, { json: { owned: false } }]) {
    const w = await world((u) => u.includes("/Asset/2/is-owned") ? bad : null), l = (await w.stages()).at(-1).l;
    assert.equal(l.find((x) => x.id === 2).owned, null);
    assert.deepEqual(w.plan(l), ["Bundle:9 170"]);
  }
  const w = await world((u) => u.includes("/Bundle/9/is-owned") ? DOWN : null);
  assert.deepEqual(w.plan((await w.stages()).at(-1).l), ["Asset:2 5"], "the same for a bundle");
});
test("an item that Roblox no longer has is not owned (break: unknown for ever, so the rest of the look can't be worn)", async () => {
  const w = await world((u) => u.includes("/Asset/2/is-owned") ? { status: 400, json: { errors: [{ code: 7, message: "The specified Asset does not exist!" }] } } : u.includes("/items/details") ? { json: { data: [] } } : null), l = (await w.stages()).at(-1).l;
  assert.equal(l.find((x) => x.id === 2).owned, false); assert.deepEqual(w.plan(l), []);
});
test("prices that can't be read: nothing to buy, and not called off sale", async () => {
  const w = await world((u) => u.includes("/items/details") ? DOWN : null), l = (await w.stages()).at(-1).l;
  assert.deepEqual(l.map((x) => x.status), ["owned", "unknown", "unknown"]);
  assert.deepEqual(w.plan(l), []);
});
test("a look from several bundles: each is asked about, and a part nobody could ask about is unknown, not off sale (break: only the first eight parts count)", async () => {
  const packs = { 9: [11, 12, 13, 14, 15, 16, 17, 18], 10: [21, 22] }, alone = [31, 32, 33, 34, 35, 36, 37], ids = [...packs[9], ...packs[10], ...alone];
  const w = await world((u, q) => {
    if (u.includes("/is-owned")) return { json: false };
    if (u.includes("/items/details")) return { json: { data: q.body.items.map((i) => i.itemType === "Bundle" ? { ...i, name: "Pack", price: 90 } : { ...i, name: "Part", isOffSale: true, priceStatus: "Off Sale" }) } };
    const part = Number(/assets\/(\d+)\/bundles/.exec(u)?.[1]), pack = Object.keys(packs).find((n) => packs[n].includes(part));
    return part ? { json: { data: pack ? [{ id: Number(pack), name: "Pack", bundleType: "BodyParts", items: packs[pack].map((id) => ({ id, type: "Asset" })) }] : [] } } : null;
  });
  let end = []; const had = new Map(), ask = () => w.lines(life(), ids.map((id) => ({ id, name: `Part ${id}`, typeId: 27 })), 5, (l) => { end = l; }, had), more = await ask();
  const at = (want) => end.filter((l) => l.kind === "Asset" && l.status === want).map((l) => l.id);
  assert.deepEqual(at("inbundle"), [...packs[9], ...packs[10]]); assert.deepEqual(at("offsale"), alone.slice(0, 6)); assert.deepEqual(at("unknown"), [37]);
  assert.equal(w.asked.filter((q) => q.url.includes("/bundles")).length, 8);
  assert.equal(more?.status, 0, "so it is asked again"); assert.equal(await ask(), undefined); assert.deepEqual(at("offsale"), alone);
});
test("no answer about a part's bundle, or about what that bundle costs: not off sale", async () => {
  for (const [lost, rest] of [[(u) => u.includes("/bundles"), ["unknown", "unknown"]], [(u, q) => u.includes("/items/details") && q.body.items[0].itemType === "Bundle", ["onsale", "inbundle", "unknown"]]]) {
    const w = await world((u, q) => lost(u, q) ? OUT : null), l = (await w.stages()).at(-1).l;
    assert.deepEqual(l.map((x) => x.status), ["owned", ...rest]);
  }
});
test("a clear no about a part's bundle is an answer (break: the rest of the look can't be bought, for ever, and a ninth part is never asked about)", async () => {
  for (const status of [400, 404]) {
    const look = [{ id: 2, name: "Shirt", typeId: 11 }, ...Array.from({ length: 9 }, (_, i) => ({ id: 11 + i, name: "Part", typeId: 28 }))];
    const w = await world((u, q) => u.includes("/bundles") ? { status, json: { errors: [{ code: 1, message: "Invalid assetId" }] } } : u.includes("/items/details") ? { json: { data: q.body.items.filter((i) => i.id === 2).map((i) => ({ ...i, price: 5 })) } } : null);
    let end; const had = new Map(), ask = () => w.lines(life(), look, 5, (l) => { end = l; }, had);
    assert.equal((await ask())?.status, 0); assert.equal(await ask(), undefined);
    assert.equal(w.asked.filter((q) => q.url.includes("/bundles")).length, 9);
    assert.deepEqual(end.map((l) => l.status), ["onsale", ...Array(9).fill("unavailable")]); assert.deepEqual(w.plan(end), ["Asset:2 5"]);
  }
});
test("a torso and a shirt sold alone wait for the price of the bundle that brings them, and for an arm whose bundle nobody named (break: they are paid for twice)", async () => {
  const look = [{ id: 1, name: "Hat", typeId: 8 }, { id: 2, name: "Shirt", typeId: 11 }, { id: 3, name: "Torso", typeId: 27 }, { id: 4, name: "Arm", typeId: 28 }];
  for (const [lost, wait] of [[(u, q) => u.includes("/items/details") && q.body.items[0].itemType === "Bundle", ["inbundle", "inbundle", "inbundle", "unknown"]], [(u) => u.includes("/bundles"), ["unknown", "unknown", "unknown"]]]) {
    let down = true, end;
    const w = await world((u, q) => down && lost(u, q) ? OUT : u.includes("/bundles") ? { json: { data: [{ id: 9, name: "Knight", items: [1, 2, 3, 4].map((id) => ({ id, type: "Asset" })) }] } }
      : u.includes("/items/details") && q.body.items[0].itemType === "Asset" ? { json: { data: q.body.items.filter((i) => i.id !== 4).map((i) => ({ ...i, price: 50 })) } } : null);
    const had = new Map(), ask = () => w.lines(life(), look, 5, (l) => { end = l; }, had);
    assert.ok(await ask()); assert.deepEqual(end.map((l) => l.status), ["owned", ...wait]); assert.deepEqual(w.plan(end), []);
    down = false; assert.equal(await ask(), undefined); assert.deepEqual(w.plan(end), ["Bundle:9 170"]);
  }
});
test("the balance is a number Roblox sent, or unknown", async () => {
  assert.equal(await (await world()).balance(life(), 5), 40);
  for (const bad of [DOWN, { json: {} }, { json: { robux: "40" } }, { json: { robux: -1 } }, { json: { robux: 1.5 } }]) assert.equal(await (await world((u) => u.includes("/currency") ? bad : null)).balance(life(), 5), null);
});
test("logged out: prices only, no question about an account", async () => {
  const w = await world(), seen = await w.stages(null);
  assert.deepEqual(seen.map((s) => s.checking), [false]);
  assert.ok(!w.asked.some((q) => /is-owned|currency/.test(q.url)));
  assert.deepEqual(w.plan(seen[0].l), []);
});
