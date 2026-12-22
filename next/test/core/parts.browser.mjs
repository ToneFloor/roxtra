// Code that loads on demand, in a real Chromium: node next/test/core/parts.browser.mjs   (CHROMIUM=<path> for another browser). About 10 s.
// Breaks if: a page part or a worker part does not load when it is first used; after a browser restart; after chrome.runtime.reload(); or after
// the updater put new files in place. MCP and every other worker part depend on this (docs/rewrite/PLAN.md, decision 30).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { copyCore } from "../kit.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-parts-")), src = path.join(dir, "src"), ext = path.join(dir, "out/chrome"), profile = path.join(dir, "profile"), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const files = {
  "msg.ts": `import { message } from "../../core/messages"; export const ask = message<void, string>("zz", { from: "roblox", input: () => undefined }); export const poke = message<string, string>("zz-poke", { from: "worker", input: (v) => typeof v === "string" ? v : null });`,
  "a.feature.ts": `import type { Feature, Start } from "../../core"; import { send } from "../../core/messages"; import { ask } from "./msg"; export const feature: Feature = { on: "always", pages: ["game"], when: "idle" };
    export const start: Start = (ctx) => { ctx.on(document, "zz-go", async () => { try { document.title = await (await import("./big")).save() + await send(ask); } catch (e) { document.title = "ERR " + (e as Error).message; } }); document.title = "ready"; };`,
  "big.ts": `import { readFor, updateFor } from "../../core/store"; const get = (o: Record<string, unknown>) => (o["rx.zz"] as number[] | undefined) ?? []; export const save = async () => { await Promise.all([1, 2, 3].map((n) => updateFor(5, ["rx.zz"], (h) => ({ "rx.zz": [...get(h), n] })))); return "saved " + get(await readFor(5, ["rx.zz"])).length; };`,
  "b.feature.ts": `import type { Feature, Start } from "../../core"; import { poke } from "./msg"; export const feature: Feature = { on: "always", pages: "*", when: { message: "zz-poke" } }; export const start: Start = (ctx) => { ctx.receive(poke, (s) => ", page heard " + s); };`,
  "worker.ts": `import { answer, toPage, type WorkerModule } from "../../core/worker"; import { ask, poke } from "./msg"; export const worker: WorkerModule = { on: [answer(ask, async (_, s) => (await import("./heavy")).run(await toPage(s.tab!.id!, poke, "hi")))] };`,
  "heavy.ts": `import { readFor } from "../../core/worker"; export const run = async (s: string) => ", part v1 sees " + ((await readFor(5, ["rx.zz"]))["rx.zz"] as number[]).length + s;`,
};
let ctx;
try {
  copyCore(src); fs.mkdirSync(path.join(src, "features/zz"));
  for (const [f, code] of Object.entries(files)) fs.writeFileSync(path.join(src, "features/zz", f), code);
  execFileSync(process.execPath, ["next/build.mjs", "chrome"], { env: { ...process.env, RX_SRC: src, RX_OUT: path.join(dir, "out") } });
  const open = async () => {
    ctx = await chromium.launchPersistentContext(profile, { ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, headless: false } : { channel: "chromium", headless: true }),
      args: [...(process.env.CHROMIUM ? ["--headless=new", "--no-sandbox"] : []), `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--host-resolver-rules=MAP * ~NOTFOUND"] });
    if (!ctx.serviceWorkers().length) await ctx.waitForEvent("serviceworker", { timeout: 25_000 });
    await wait(1000); // the settings page opens itself after an install, in the first empty tab: never in ours
    // Without developer mode Chromium switches an unpacked extension off when it reloads. Windows ignores that setting in a profile file, so set it here.
    const p = await ctx.newPage(); await p.goto("chrome://extensions"); await p.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })); await p.close();
  };
  const visit = async () => {
    const p = await ctx.newPage(), title = (t) => p.waitForFunction(t, null, { timeout: 5000 }).catch(() => {});
    await p.route(/^https?:/, (r) => r.request().resourceType() === "document" ? r.fulfill({ contentType: "text/html", body: "<!doctype html><body>x</body>" }) : r.abort());
    await p.goto("https://www.roblox.com/games/1818/x"); await title(() => document.title === "ready");
    await p.evaluate(() => document.dispatchEvent(new Event("zz-go"))); await title(() => document.title !== "ready");
    const t = await p.title(); await p.close(); return t;
  };
  const want = (n, v = 1) => `saved ${n}, part v${v} sees ${n}, page heard hi`;
  await open(); assert.equal(await visit(), want(3), "first use");
  await ctx.close(); await open(); assert.equal(await visit(), want(6), "after a browser restart");
  const reload = async () => { await ctx.serviceWorkers()[0].evaluate(() => { setTimeout(() => chrome.runtime.reload(), 50); }).catch(() => {}); await wait(1500); };
  await reload(); assert.equal(await visit(), want(9), "after chrome.runtime.reload()");
  const change = (f, from, to) => { const at = path.join(ext, f), old = fs.readFileSync(at, "utf8"), now = old.replace(from, to); assert.notEqual(now, old); fs.writeFileSync(at, now); };
  change("w/zz-heavy.js", "part v1", "part v2"); change("manifest.json", /"version": "([\d.]+)"/, '"version": "$1.1"');
  await reload(); assert.equal(await visit(), want(12, 2), "new files from the updater, then a reload");
  console.log("PASS parts");
} finally { await ctx?.close(); fs.rmSync(dir, { recursive: true, force: true }); }
