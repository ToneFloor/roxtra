// The second way to a Limited's prices. Breaks if: market insights go away because one of Roblox's two answers is down, or a refusal is answered with more questions.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const { detailsAnyway } = await load("features/items/data.ts");
const item = { type: "Asset", id: 5 }, row = { id: 5, itemType: "Asset", lowestResalePrice: 900, itemRestrictions: ["Collectible"] };
/** `one` and `list`: Roblox's answers, a number being a refusal with that status. */
const roblox = (one, list) => { const asked = []; return { asked, ask: async (url, o) => { asked.push(o.body ? "list" : "one"); const a = o.body ? list : one; if (typeof a === "number") throw Object.assign(new Error("refused"), { status: a }); return o.parse(a); } }; };

test("the item's own answer is enough", async () => { const r = roblox(row, 500); assert.equal((await detailsAnyway(r.ask, item)).lowestResalePrice, 900); assert.deepEqual(r.asked, ["one"]); });
test("it fails: the list answers", async () => { const r = roblox(404, { data: [row] }); assert.equal((await detailsAnyway(r.ask, item)).lowestResalePrice, 900); assert.deepEqual(r.asked, ["one", "list"]); });
test("another item in the list is not this one", async () => { await assert.rejects(detailsAnyway(roblox(404, { data: [{ ...row, id: 6 }] }).ask, item), /refused/); });
test("too many questions: no further one", async () => { const r = roblox(429, { data: [row] }); await assert.rejects(detailsAnyway(r.ask, item), /refused/); assert.deepEqual(r.asked, ["one"]); });
