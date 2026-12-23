// Saved servers. What breaks: a second tab erasing the first one's pin, 0.8.0's lists read wrong, something unreadable saved over, an import that starts Roblox.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, load, startWorker } from "../kit.mjs";

let data;
const P = "roxtra.servers.private", R = "roxtra.servers.recent", LINK = "https://www.roblox.com/share?code=abcdef0123456789&type=Server";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Its own copy of the code, like another tab. */
const tab = () => load(null, { code: `export * from "./features/servers/game/store.shared"; export * from "./features/servers/private/saved"; export * from "./features/servers/game/recent.model";` });
beforeEach(async () => { fakePage("https://www.roblox.com/games/11/x"); data = fakeChrome().storage.local.data; await startWorker("export const worker = {};"); });

test("two tabs: a pin in one and a link in the other both stay, and so do two joins", async () => {
  const [a, b] = [await tab(), await tab()];
  await Promise.all([
    a.changeSaved(1, P, a.openPrivate, (now) => a.togglePin(now, "111")),
    b.changeSaved(1, P, b.openPrivate, (now) => b.addLink(now, 11, LINK, "Hangout", 5)),
    a.changeSaved(1, R, a.openRecent, (now) => a.addRecent(now, 11, id(1), 10)),
    b.changeSaved(1, R, b.openRecent, (now) => b.addRecent(now, 11, id(2), 20)),
  ]);
  const saved = data[`${P}@1`];
  assert.deepEqual([saved.pinned, saved.links.map((l) => l.url)], [["111"], [LINK]], "breaks if a change is made on what this tab read earlier");
  assert.deepEqual(data[`${R}@1`]["11"].map((e) => e.id).sort(), [id(1), id(2)]);
});

test("0.8.0's lists: read whole, and written back with nothing lost", async () => {
  const old = { pinned: ["111", "222"], hidden: ["333"], links: [{ placeId: 11, url: LINK, name: "Hangout", at: 5 }, { placeId: 12, url: "https://www.roblox.com/games/12?privateServerLinkCode=A-b_9", name: "", at: 6 }] };
  const recent = { 11: [{ id: id(1), t: 20 }, { id: id(2), t: 10 }], 12: [{ id: id(3), t: 5 }] }, a = await tab();
  data[`${P}@1`] = structuredClone(old); data[`${R}@1`] = structuredClone(recent);
  assert.deepEqual(await a.readSaved(1, P, a.openPrivate), old); assert.deepEqual(await a.readSaved(1, R, a.openRecent), recent);
  await a.changeSaved(1, P, a.openPrivate, (now) => a.togglePin(a.togglePin(now, "444"), "444"));
  await a.changeSaved(1, R, a.openRecent, (now) => a.addRecent(now, 13, id(4), 30));
  assert.deepEqual(data[`${P}@1`], old, "breaks if a field is renamed or dropped"); assert.deepEqual(data[`${R}@1`], { ...recent, 13: [{ id: id(4), t: 30 }] });
});

test("lists from before accounts go to the first account seen, and to no other", async () => {
  const a = await tab();
  data[P] = { pinned: ["111"], hidden: [], links: [] };
  assert.deepEqual((await a.readSaved(1, P, a.openPrivate)).pinned, ["111"]); assert.deepEqual((await a.readSaved(2, P, a.openPrivate)).pinned, []);
});

test("damaged entries are dropped and the rest stays; a value that can't be read is not saved over", async () => {
  const a = await tab();
  data[`${P}@1`] = { pinned: ["111", 5, "../x", null], hidden: "junk", links: [{ placeId: 11, url: LINK, name: "ok", at: 1 }, { placeId: 11, url: "https://evil.example/share?code=abcdef0123456789&type=Server" }, null] };
  data[`${R}@1`] = { 11: [{ id: id(1), t: 1 }, { id: "x y", t: 2 }, { id: id(2), t: "later" }], home: [{ id: id(3), t: 1 }], 12: "junk" };
  const p = await a.readSaved(1, P, a.openPrivate);
  assert.deepEqual([p.pinned, p.hidden, p.links.map((l) => l.name)], [["111"], [], ["ok"]]); assert.deepEqual(await a.readSaved(1, R, a.openRecent), { 11: [{ id: id(1), t: 1 }] });
  for (const [key, open] of [[P, a.openPrivate], [R, a.openRecent]]) {
    data[`${key}@2`] = "from a newer version";
    await assert.rejects(a.changeSaved(2, key, open, () => ({})), /can't be read/);
    assert.equal(data[`${key}@2`], "from a newer version", "breaks if a damaged value becomes an empty list");
  }
});

test("a saved link spelled another way stays, spelled as today, and two spellings are one (breaks if it is dropped when read: the next save deletes it for good)", async () => {
  const a = await tab(), link = (path) => `https://www.roblox.com/games/${path}?privateServerLinkCode=x`;
  data[`${P}@1`] = { pinned: [], hidden: [], links: [{ placeId: 123, url: link("00123"), name: "newest", at: 3 }, { placeId: 123, url: link("123/Some-Name"), name: "older", at: 2 }, { placeId: 12, url: link("12/Some-Name"), name: "other game", at: 1 }] };
  await a.changeSaved(1, P, a.openPrivate, (now) => a.togglePin(now, "111"));
  assert.deepEqual(data[`${P}@1`], { pinned: ["111"], hidden: [], links: [{ placeId: 123, url: link(123), name: "newest", at: 3 }, { placeId: 12, url: link(12), name: "other game", at: 1 }] });
});

test("a settings file never starts Roblox, tracks or acts on the account", async () => {
  const { SETTINGS } = await load("core/settings/registry.ts"), { planImport } = await load("core/settings/import.ts");
  const risky = SETTINGS.filter((s) => s.risk && /^(servers|playtime|discover)\./.test(s.id)), on = (s) => s.type === "select" ? s.choices.map((o) => o.value).find((v) => v !== s.default) : true;
  for (const must of ["servers.joinMode", "servers.psRegen", "servers.psQuick", "servers.privateManage", "servers.region", "playtime.track"]) assert.ok(risky.some((s) => s.id === must), `${must} lost its risk mark`);
  const file = Object.fromEntries(risky.map((s) => [s.id, on(s)])), plan = planImport(file, {});
  for (const s of risky) { assert.ok(plan.apply[s.id] === undefined || plan.apply[s.id] === s.default || plan.apply[s.id] === false, `${s.id} switched on by a file`); assert.ok(plan.blocked.includes(s.id), `${s.id} not named as blocked`); }
});
