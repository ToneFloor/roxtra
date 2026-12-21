// MOCK ONLY: "Fix outfits with deleted items" on /my/avatar, render step (bug 2026-12-18: live cards got the badge but never the picture).
// The mock is stricter than the one in e2e-avtabs.mjs and closer to real outfits: v3 outfit details carry per-asset meta (layered order /
// puffiness / version, a dynamic head's staticFacialAnimation, identity position/rotation/scale on rigid accessories); the render route
// answers 400 when it is sent meta it does not take (ASSUMED rule: the route's exact validation was not seen live), and stays Pending for
// 8 polls (the old loop gave up after 8). Checks: the broken card's img ends up with the rendered picture; the body sent is cleaned; a
// failed render records why on the card (data-rx-ob-err) and is asked again later.
// Run: node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-outfitrepair.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, steps } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const ctx = await launchTempContext("rx-orp-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(15_000); ctx.setDefaultNavigationTimeout(30_000);
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx);
await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "avatar.studio": false, "avatar.repair": true } }); });
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const PLACEHOLDER = "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter";
const HEX = "FFCC99", C3 = { headColor3: HEX, torsoColor3: HEX, rightArmColor3: HEX, leftArmColor3: HEX, rightLegColor3: HEX, leftLegColor3: HEX };
const SC = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 };
const I = { position: { X: 0, Y: 0, Z: 0 }, rotation: { X: 0, Y: 0, Z: 0 }, scale: { X: 1, Y: 1, Z: 1 } };
const A = (id, t, tn, name, meta) => ({ id, name, assetType: { id: t, name: tn }, currentVersionId: id * 10, ...(meta ? { meta } : {}) });
const OUTFITS = {
  4001: { id: 4001, name: "Layered look", playerAvatarType: "R15", bodyColor3s: { ...C3 }, scale: { ...SC }, assets: [
    A(41, 11, "Shirt", "[ Content Deleted ]"), A(42, 67, "JacketAccessory", "Jacket", { order: 11, puffiness: 1, version: 1 }),
    A(43, 79, "DynamicHead", "Head", { headShape: 0, staticFacialAnimation: true, version: 1 }), A(44, 8, "Hat", "Cap", { ...I, version: 1 }), A(45, 41, "HairAccessory", "Hair")] },
  4002: { id: 4002, name: "Never renders", playerAvatarType: "R15", bodyColor3s: { ...C3 }, scale: { ...SC }, assets: [A(51, 2, "TShirt", "[ Content Deleted ]"), A(52, 8, "Hat", "Cap 2")] },
};
const reads = { render: [], bad: 0 }; const leaks = [], errs = [];
const card = (id, name) => `<li class="list-item item-card seven-column" data-id="${id}"><div class="item-card-container"><a class="item-card-thumb-container"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="Outfit"><span class="thumbnail-2d-container icon-blocked"><img alt="" src="${PLACEHOLDER}"></span></div></a><div class="item-card-caption"><div class="item-card-name">${name}</div></div></div></li>`;
const HTML = `<!doctype html><html><head><meta name="user-data" data-userid="10"><title>Avatar</title><style>body{margin:0;font:16px Arial}#content{width:970px;margin:0 auto}
.item-cards-stackable{display:flex;gap:8px;list-style:none;padding:0}.item-card{width:126px}.item-card-thumb{width:126px;height:126px;background:#e3e5e8}.thumbnail-2d-container,.thumbnail-2d-container img{display:block;width:100%;height:100%}</style></head>
<body class="light-theme rbx-body"><div id="content"><ul id="horizontal-tabs"></ul><ul class="item-cards-stackable">${card(4001, "Layered look")}${card(4002, "Never renders")}</ul></div></body></html>`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().url()); r.abort(); });
  await page.route("https://www.roblox.com/my/avatar**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HTML }));
  await page.route(/^https:\/\/t[r0-7]\.rbxcdn\.com\//, (r) => r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: png }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await page.route(/thumbnails\.roblox\.com\/v1\/users\/outfits\?/, (r) => { const ids = new URL(r.request().url()).searchParams.get("userOutfitIds").split(",").map(Number);
    json(r, { data: ids.map((id) => ({ targetId: id, state: "Blocked", imageUrl: "", version: "TN3" })) }); });
  await page.route(/thumbnails\.roblox\.com\/v1\/assets\?/, (r) => { const ids = new URL(r.request().url()).searchParams.get("assetIds").split(",").map(Number);
    json(r, { data: ids.map((id) => ({ targetId: id, state: [41, 51].includes(id) ? "Blocked" : "Completed", imageUrl: "https://t0.rbxcdn.com/a.png" })) }); });
  await page.route(/avatar\.roblox\.com\/v3\/outfits\/(\d+)\/details/, (r) => { const id = Number(/outfits\/(\d+)\//.exec(r.request().url())[1]); OUTFITS[id] ? json(r, OUTFITS[id]) : json(r, {}, 404); });
  await page.route("https://avatar.roblox.com/v2/avatar/avatar", (r) => json(r, { playerAvatarType: "R15", bodyColor3s: C3, scales: SC, assets: [], emotes: [] }));
  await page.route("https://avatar.roblox.com/v1/avatar/render", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) return json(r, { errors: [{ code: 0, message: "Token Validation Failed" }] }, 403, { "x-csrf-token": "tok-render" });
    const body = req.postDataJSON(); const ids = body.avatarDefinition.assets.map((a) => a.id);
    // assumed validation: raw meta the route does not take is a 400
    if (body.avatarDefinition.assets.some((a) => a.meta && ("staticFacialAnimation" in a.meta || (a.meta.scale && a.meta.scale.X === 1 && a.meta.position?.X === 0)))) { reads.bad++; return json(r, { errors: [{ code: 1, message: "Invalid meta" }] }, 400); }
    if (ids.includes(52)) return json(r, { targetId: 0, state: "Error", imageUrl: null });
    const key = JSON.stringify(body); const seen = reads.render.filter((b) => b === key).length; reads.render.push(key);
    json(r, seen < 8 ? { targetId: 0, state: "Pending" } : { targetId: 0, state: "Completed", imageUrl: "https://t0.rbxcdn.com/repaired-4001.png" });
  });
  // the broken card gets its picture
  await step("the broken card gets its picture", async () => {
  await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('li[data-id="4001"] [data-rx=outfit-unavailable]', { timeout: 20000 });
  await page.waitForSelector('li[data-id="4001"] img[data-rx=outfit-repaired]', { timeout: 45000 }).catch(() => {});
  const R = await page.evaluate(() => {
    const c = document.querySelector('li[data-id="4001"]'), pic = c.querySelector("img[data-rx=outfit-repaired]"), th = c.querySelector(".item-card-thumb").getBoundingClientRect();
    if (pic) pic.style.pointerEvents = "auto"; // the picture ignores the pointer; let elementFromPoint see it for this probe
    const pr = pic?.getBoundingClientRect(); const top = pr && document.elementFromPoint(pr.x + pr.width / 2, pr.y + pr.height / 2);
    return { src: pic?.getAttribute("src"), loaded: !!pic && pic.complete && pic.naturalWidth > 0, covers: !!pr && Math.abs(pr.width - th.width) < 1 && Math.abs(pr.height - th.height) < 1,
      onTop: top === pic || !!top?.closest?.(".rx-ob-badge"), placeholder: getComputedStyle(c.querySelector("img:not(.rx-ob-pic)")).visibility, err: c.querySelector('[data-rx-ob-id]')?.dataset.rxObErr ?? null, ...(pic && (pic.style.pointerEvents = "") , {}) };
  });
  check("broken card: its img ends up with the rendered picture (loaded, covering the thumb, on top, placeholder hidden)",
    R.src === "https://t0.rbxcdn.com/repaired-4001.png" && R.loaded && R.covers && R.onTop && R.placeholder === "hidden" && !R.err, JSON.stringify(R));
  });
  // what was asked for
  await step("what was asked for", async () => {
  const sent = reads.render.map((k) => JSON.parse(k)).at(-1);
  const metas = Object.fromEntries((sent?.avatarDefinition.assets ?? []).map((a) => [a.id, a.meta ?? null]));
  check("render body: deleted item left out; meta cleaned (layered kept, head flag and identity refinement dropped)",
    !!sent && !("41" in metas) && JSON.stringify(metas["42"]) === JSON.stringify({ order: 11, puffiness: 1, version: 1 }) && metas["43"] === null && metas["44"] === null && reads.bad === 0, JSON.stringify({ metas, bad: reads.bad }));
  check("render polled past the old 8-try limit (Pending x8, then Completed)", reads.render.length === 9, String(reads.render.length));
  });
  // a picture Roblox refuses
  await step("a picture Roblox refuses", async () => {
  await page.waitForFunction(() => document.querySelector('li[data-id="4002"] [data-rx-ob-id]')?.dataset.rxObErr, null, { timeout: 20000 }).catch(() => {});
  const err = await page.evaluate(() => ({ err: document.querySelector('li[data-id="4002"] [data-rx-ob-id]')?.dataset.rxObErr, pic: !!document.querySelector('li[data-id="4002"] .rx-ob-pic'), badge: document.querySelector('li[data-id="4002"] .rx-ob-badge')?.textContent }));
  check("a render Roblox refuses: badge stays, no picture, the reason is on the card (data-rx-ob-err)", err.err === "state Error" && !err.pic && err.badge === "1 item unavailable", JSON.stringify(err));
  await page.screenshot({ path: path.join(OUT, "outfitrepair.png"), clip: { x: 150, y: 0, width: 400, height: 200 } });
  check("no Roblox request escaped the mocks", leaks.length === 0, leaks.join(" "));
  });
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const fail = results.filter((x) => !x).length;
console.log(`\n${results.length - fail}/${results.length} passed`);
process.exit(fail ? 1 : 0);
