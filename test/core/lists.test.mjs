// The real start of a page (core/boot.ts) with made-up feature lists. Breaks if: a user who changed nothing loads the second list, a changed
// setting does not, a feature of the second list needs a reload to start or stop, or a list that will not load is silent or given up for good.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";

const feature = (name) => `export default()=>({start(ctx){log.push("+${name}");ctx.undo(()=>log.push("-${name}"))}})`;
let code;
const FILES = {
  "page-all": `export default()=>({LATER:"<ui.hideUpsells><streamer.preset>",ROWS:[["a/always","always","*","now",[]]]})`,
  "later-all": `export default()=>({ROWS:[["a/late",{any:["ui.hideUpsells",{id:"streamer.preset",not:"off"}]},"*","now",[]]]})`,
  "page-game": `export default()=>({LATER:"<games.tabOrder>",ROWS:[["a/game","games.badges",["game"],"now",[]],["a/both","always",["game"],"now",[]]]})`,
  "page-home": `export default()=>({ROWS:[["a/both","always",["home"],"now",[]]]})`,
  "later-game": `export default()=>({ROWS:[["a/order",{all:["games.badges","games.tabOrder"]},["game"],"now",[]]]})`,
  "a-always": feature("always"), "a-late": feature("late"), "a-game": feature("game"), "a-both": feature("both"), "a-order": feature("order"),
};
let page, asked, gone, n = 0;
async function boot(stored = {}, path = "/games/1818/x", lost = []) {
  page = fakePage("https://www.roblox.com" + path);
  const chrome = fakeChrome({ local: { "roxtra.settings": stored } });
  asked = []; gone = new Set(lost); globalThis.log = [];
  Object.defineProperty(globalThis, "__rx", { value: undefined, configurable: true, writable: true });
  chrome.runtime.getURL = (p) => { const f = p.slice(2).replace(/\.js(\?\d+)?$/, ""); if (!f.startsWith("pack-")) asked.push(f); return `data:text/javascript,${encodeURIComponent(gone.has(f) || !FILES[f] ? "throw new Error('gone')" : FILES[f].replace(/<(.+?)>/g, (_, id) => code(id)))}//${n++}`; };
  code ??= (await load("core/settings/code.ts")).codeOf;
  await load("core/boot.ts", { extra: { "rx:features": { BARE: [] } } });
  await page.calm(60);
  return async (patch) => { log.length = asked.length = 0; await chrome.storage.local.set({ "roxtra.settings": { ...chrome.storage.local.data["roxtra.settings"], ...patch } }); await page.calm(60); };
}
const seconds = () => asked.filter((f) => f.startsWith("later-"));

test("nothing changed: no second list. A change starts its features in the open tab, off stops them, and nothing starts twice", async () => {
  const save = await boot();
  assert.deepEqual([log.sort(), seconds()], [["+always", "+both", "+game"], []]);
  await save({ "games.smallThumb": true });
  assert.deepEqual([log, asked], [[], []], "a setting no second list waits for");
  await save({ "games.tabOrder": true });
  assert.deepEqual([log, asked], [["+order"], ["later-game", "a-order"]]);
  await save({ "games.badges": false });
  assert.deepEqual(log.sort(), ["-game", "-order"]);
  await save({ "games.badges": true });
  assert.deepEqual([log.sort(), seconds()], [["+game", "+order"], []]);
  await save({ "streamer.preset": "recording" });
  assert.deepEqual([log, seconds()], [["+late"], ["later-all"]], "one of `any`, and a choice that left its default");
  await save({ "streamer.preset": "off" });
  assert.deepEqual(log, ["-late"]);
});

test("changed before: the second list comes with the page, after what everybody has", async () => {
  await boot({ "games.tabOrder": true });
  assert.deepEqual([[...log].sort(), seconds()], [["+always", "+both", "+game", "+order"], ["later-game"]]);
});

test("a list that will not load is said, costs only its own features, and is asked for again until it comes", async (t) => { // breaks if: a file lost once, or twice, costs a page those features until a reload
  const said = t.mock.method(console, "warn", () => {}), save = await boot(), real = setTimeout;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pass = async (ms) => { for (; ms > 0; ms -= 500) { t.mock.timers.tick(500); await new Promise((r) => real(r, 5)); } };
  gone.add("later-game");
  void save({ "games.tabOrder": true }); await pass(1000); // asked twice by itself, half a second apart
  assert.deepEqual([log, seconds(), said.mock.callCount()], [[], ["later-game", "later-game"], 1]);
  await pass(4000); assert.equal(seconds().length, 4, "twice more after three seconds");
  await pass(10_000); assert.equal(seconds().length, 4, "then it waits");
  gone.clear(); await pass(6000);
  assert.deepEqual([log, seconds().length], [["+order"], 5]);
});

test("the page's own list lost at the start: the features of every page run, its own come a moment later", async (t) => { // breaks if: a list lost while the page opens is given up
  t.mock.method(console, "warn", () => {});
  await boot({}, "/games/1818/x", ["page-game"]); await page.calm(700);
  assert.deepEqual(log, ["+always"]);
  gone.clear();
  await page.calm(3100);
  assert.deepEqual(log.sort(), ["+always", "+both", "+game"]);
});

test("a feature of several pages is in each page's list with that page only: it runs on all of them after a move inside the tab", async () => {
  await boot();
  log.length = 0;
  page.go("/home"); page.body.append(page.el("main")); await page.calm(700);
  assert.deepEqual(log.sort(), ["+both", "-both", "-game"]);
  log.length = 0;
  page.go("/games/99/Other"); page.body.append(page.el("main")); await page.calm(700);
  assert.deepEqual(log.sort(), ["+both", "+game", "-both"]);
});
