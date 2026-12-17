// A recovery cookie may exist while these features run. They need key names or scoped friend records only.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";

const out = await esbuild.build({ stdin: { contents: `
  export * from "./src/shared/userPicker";
  export * from "./src/shared/friendcat";
  export * from "./src/shared/playtime";
  export * from "./src/shared/accounts";
`, resolveDir: process.cwd() }, bundle: true, format: "esm", write: false });
globalThis.document = { getElementById: () => ({}) }; // userPicker injects styles at import
const api = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
for (const modern of [true, false]) {
  const data = { "rx.accounts.restore": { value: "SENTINEL" }, "rx.pt.m.2026-12@7": {}, "rx.pt.m.2026-12@8": {}, "roxtra.friends.pins@7": [10] };
  const reads = [];
  const area = {
    getKeys: modern ? async () => Object.keys(data) : undefined,
    async get(keys) {
      reads.push(keys);
      if (keys === null) return data;
      return Object.fromEntries(keys.map((k) => [k, data[k]]));
    },
  };
  assert.deepEqual(await api.usersWithData(area, ["rx.pt."], 9), [7, 8, 9]);
  assert.deepEqual(reads, modern ? [] : [null], "use getKeys when available");
  const keys = await api.storageKeys(area);
  assert.deepEqual(api.playtimeKeysOfUser(keys, 7), ["rx.pt.m.2026-12@7"]);
  const friends = await api.readFriendData(area);
  assert.deepEqual(friends, { "roxtra.friends.pins@7": [10] });
  const file = api.collectFriendData(friends);
  assert.deepEqual(file.accounts[7].pins, [10]);
  file.accounts[7].pins.push(11);
  assert.deepEqual(api.mergeFriendData(friends, file).set, { "roxtra.friends.pins@7": [10, 11] });
  assert.deepEqual(reads.filter((x) => x !== null), [["roxtra.friends.pins@7"]]);
  if (modern) assert.ok(!reads.includes(null));
}
for (const path of ["background/playtime", "options/playtime", "shared/settingsUi", "shared/userPicker"]) {
  assert.doesNotMatch(fs.readFileSync("src/" + path + ".ts", "utf8"), /\.get\(null\)/);
}
console.log("accountstorage ok");
