// Lists that come in pages. A page read twice, or a cut list that looks whole, makes a sum over payments wrong without a sign.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const { pages } = await load("features/mcp/groups/kit.ts");

/** `list`: cursor -> [rows, next cursor], or a status. */
const read = async (list, max, cursor, base = "https://games.roblox.com/v1/x?limit=10") => {
  const asked = [], f = async (url) => { const at = new URL(url).searchParams.get("cursor") ?? ""; asked.push(at); const a = list[at]; return typeof a === "number" ? new Response("{}", { status: a, headers: { "retry-after": "60" } }) : Response.json({ data: a[0], nextPageCursor: a[1] }); };
  const r = await pages(base, f, max, cursor).catch((e) => e);
  return { asked, r };
};

test("a list that runs in a circle is read once, also when it comes back to the cursor it was started with", async () => {
  const ring = { a: [[{ n: 1 }], "b"], b: [[{ n: 2 }], "a"] };
  assert.deepEqual(await read(ring, 9, "a"), { asked: ["a", "b"], r: { rows: [{ n: 1 }, { n: 2 }], nextCursor: null } });
  assert.deepEqual(await read({ a: [[{ n: 1 }], "a"] }, 9, "a"), { asked: ["a"], r: { rows: [{ n: 1 }], nextCursor: null } });
});

test("a list that was cut short says so and where to go on", async () => {
  const list = { "": [[{ n: 1 }, null, "x"], "a+/=&b"], "a+/=&b": [[{ n: 2 }], "c"], c: 429 };
  assert.deepEqual(await read(list, 2, undefined, "https://games.roblox.com/v1/x"), { asked: ["", "a+/=&b"], r: { rows: [{ n: 1 }, { n: 2 }], nextCursor: "c" } });
  assert.deepEqual((await read(list, 5)).r, { rows: [{ n: 1 }, { n: 2 }], nextCursor: "c", rateLimited: true });
  assert.equal((await read(list, 5, "c")).r.code, "http_error", "nothing read yet: Roblox's no, not an empty list");
  assert.equal((await read({ "": [[{ n: 1 }], "c"], c: 403 }, 5)).r.code, "http_error", "only a 429 leaves a part");
  assert.equal((await read({ "": [null, null] }, 5)).r.code, "bad_response");
});
