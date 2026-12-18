// Bundle item IDs (shared/bundleids.ts): parts list and the "Copy all IDs" text.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/bundleids.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const parts = m.bundleParts([
  { id: 5, type: "UserOutfit", name: "Look" }, { id: 1, type: "Asset", name: " Arm " }, { id: 1, type: "Asset", name: "dup" },
  { id: 0, type: "Asset" }, { id: 2.5, type: "Asset" }, null, { id: 3, type: "Asset" },
]);
assert.deepEqual(parts.map((p) => [p.id, p.type, p.name]), [[1, "Asset", "Arm"], [3, "Asset", "Asset 3"], [5, "UserOutfit", "Look"]]);
assert.equal(m.allIdsText(parts), "1, 3");
assert.deepEqual(m.bundleParts(undefined), []);
console.log("bundleids: ok");
