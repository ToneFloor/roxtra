// The ROXTRA item block: ordering of its pieces (shared/itemanchor.ts placeOrdered) and the Wear / Take off plan (shared/itemwear.ts planWear).
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const a = await load("src/shared/itemanchor.ts");
const w = await load("src/shared/itemwear.ts");

// ── order: three scripts fill the stack and any of them can finish first ──
const node = (name) => { const at = {}; return { name, getAttribute: (k) => at[k] ?? null, setAttribute: (k, v) => { at[k] = v; } }; };
const stackOf = () => { const kids = []; return { kids, get children() { return kids; }, insertBefore(n, ref) { const i = kids.indexOf(n); if (i >= 0) kids.splice(i, 1); kids.splice(ref ? kids.indexOf(ref) : kids.length, 0, n); } }; };
const names = (s) => s.kids.map((k) => k.name).join(",");
for (const order of [["block", "market"], ["market", "block"]]) {
  const s = stackOf(); const n = { block: node("block"), market: node("market") };
  for (const k of order) a.placeOrdered(s, n[k], k === "block" ? a.ORDER_BLOCK : a.ORDER_MARKET);
  assert.equal(names(s), "block,market", `the block stays above the market chart whichever script finishes first (${order})`);
}
{ // rows: any arrival order gives details, wear, file, watch, history; the same row asked again does not move
  const s = stackOf(); const r = { details: node("details"), wear: node("wear"), file: node("file"), watch: node("watch"), history: node("history") };
  const ord = { details: 10, wear: 20, file: 30, watch: 40, history: 50 };
  for (const k of ["watch", "history", "details", "file", "wear"]) a.placeOrdered(s, r[k], ord[k]);
  assert.equal(names(s), "details,wear,file,watch,history");
  a.placeOrdered(s, r.file, 30);
  assert.equal(names(s), "details,wear,file,watch,history", "placing a row again keeps its place");
}

// ── wear plan ──
const hat = (id, n = "Hat") => ({ id, name: n, assetType: { id: 8, name: "Hat" } });
const rules = { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 10 }, { id: 11, name: "Shirt", maxNumber: 1 }, { id: 2, name: "TShirt", maxNumber: 0 }] };
const cur = { type: "R15", assets: [hat(1, "Old hat")], colors: null, scales: null };
const t = { id: 2, name: "New hat", assetTypeId: 8 };
const put = w.planWear(cur, t, true, rules);
assert.deepEqual(put.assets.map((x) => x.id).sort(), [1, 2]);
assert.ok(put.lines.some((l) => /Put on \(1\): New hat/.test(l)), put.lines.join("|"));
const off = w.planWear(cur, { id: 1, name: "Old hat", assetTypeId: 8 }, false, rules);
assert.deepEqual(off.assets, []);
assert.ok(off.lines.some((l) => /Take off \(1\): Old hat/.test(l)));
assert.match(w.planWear(cur, { id: 1, name: "Old hat", assetTypeId: 8 }, true, rules).error, /already/, "wearing it twice sends nothing");
assert.match(w.planWear(cur, t, false, rules).error, /not wearing/, "taking off what is not worn sends nothing");
assert.ok(w.planWear(cur, { id: 3, name: "Tee", assetTypeId: 2 }, true, rules).error, "types Roblox's API will not wear are refused before any request");
const full = { ...cur, assets: Array.from({ length: 10 }, (_, i) => hat(100 + i)) };
assert.match(w.planWear(full, t, true, rules).error, /limit/, "the accessory limit is explained, nothing is sent");
const shirt = { ...cur, assets: [{ id: 9, name: "Old shirt", assetType: { id: 11, name: "Shirt" } }] };
const sw = w.planWear(shirt, { id: 10, name: "New shirt", assetTypeId: 11 }, true, rules);
assert.deepEqual(sw.assets.map((x) => x.id), [10], "a shirt replaces the shirt you wear");
assert.equal(w.isWorn(cur, 1), true); assert.equal(w.isWorn(cur, 5), false);
console.log("itemblock unit tests: PASS");
