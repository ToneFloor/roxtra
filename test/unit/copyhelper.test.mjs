import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { build } from "esbuild";

test("the idle bundle ships no Roblox request or response-cache implementation", async () => {
  const { metafile } = await build({
    entryPoints: ["src/content/coreidle.ts"], bundle: true, write: false, metafile: true, minify: true,
  });
  const { inputs } = Object.values(metafile.outputs)[0];
  for (const file of ["src/shared/api.ts", "src/shared/rcache.ts"]) {
    assert.equal(inputs[file]?.bytesInOutput ?? 0, 0, file);
  }
});

test("menus in supported frames deliver to the top-level copy helper", async () => {
  let click, receive;
  const writes = [], messages = [];
  const runtime = { id: "self", onMessage: { addListener(fn) { receive = fn; } } };
  const chrome = {
    runtime: { ...runtime, onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
    contextMenus: { onClicked: { addListener(fn) { click = fn; } } },
    tabs: { async sendMessage(tab, msg, opts) {
      messages.push([tab, { ...msg }, opts.frameId]);
      if (!msg.universeOf && opts.frameId === 0) receive(msg, runtime);
    } },
  };
  const world = vm.createContext({
    chrome, URL,
    // Leave writes pending so no toast or clipboard fallback can run.
    navigator: { clipboard: { writeText(text) { writes.push(text); return new Promise(() => {}); } } },
  });
  for (const entry of ["background/contextmenu", "content/copyhelper"]) {
    const out = await build({ entryPoints: ["src/" + entry + ".ts"], bundle: true, write: false });
    vm.runInContext(out.outputFiles[0].text, world);
  }
  const frame = { frameId: 4, pageUrl: "https://www.roblox.com/home", frameUrl: "https://www.roblox.com/games/456" };
  const send = (menuItemId, linkUrl) => click({ menuItemId, linkUrl, ...frame }, { id: 7 });
  const game = "https://www.roblox.com/de/games/123/Test?privateServerLinkCode=fixture";
  send("rx-copy-id", game);
  send("rx-copy-link", game);
  assert.deepEqual(writes, ["123", "https://www.roblox.com/games/123"]);
  assert.deepEqual(messages, [
    [7, { type: "rx-copy", text: "123", what: "ID" }, 0],
    [7, { type: "rx-copy", text: "https://www.roblox.com/games/123", what: "Link" }, 0],
  ]);
  receive({ type: "rx-copy", text: "ignored" }, { id: "other" });
  receive({ type: "rx-copy", universeOf: -1 }, runtime);
  send("rx-copy-universe", "https://www.roblox.com/catalog/123");
  send("rx-copy-universe", "https://www.roblox.com/games/0");
  send("rx-copy-universe", undefined);
  send("unrelated-action", game);
  for (const bad of [{ frameUrl: undefined }, { frameUrl: "https://www.roblox.com.invalid/" }, { pageUrl: "https://example.org/" }])
    click({ ...frame, ...bad, menuItemId: "rx-copy-id", linkUrl: game }, { id: 7 });
  assert.equal(messages.length, 2);
  assert.equal(writes.length, 2);

  send("rx-copy-universe", game);
  click({ menuItemId: "rx-copy-page-universe", pageUrl: game }, { id: 8 });
  click({ menuItemId: "rx-copy-page-universe", ...frame }, { id: 7 });
  assert.deepEqual(messages.slice(2), [
    [7, { type: "rx-copy", universeOf: 123 }, 0],
    [8, { type: "rx-copy", universeOf: 123 }, 0],
    [7, { type: "rx-copy", universeOf: 456 }, 0],
  ]);
});
