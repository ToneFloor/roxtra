// MOCK ONLY: "Equip multiple accessories in the editor" (avatar.gridMulti) and the "Advanced" panel (avatar.advanced) on a stand-in /my/avatar.
// The page copies Roblox's card markup (docs/port/specs/live-selectors.md, /my/avatar) for the Recent tab; each card has a stand-in for
// Roblox's own click handler (records window.__native). Every avatar API is stubbed; anything else outside www is aborted and fails the run.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-avg-")), { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// ── mock world ──
const TYPES = { 8: "Hat", 11: "Shirt", 41: "Hair Accessory", 42: "Face Accessory", 43: "Neck Accessory", 44: "Shoulder Accessory", 45: "Front Accessory", 46: "Back Accessory", 47: "Waist Accessory", 61: "Emote Animation", 65: "Shirt Accessory", 67: "Jacket Accessory" };
const ITEMS = { 101: [8, "Cool Cap"], 201: [8, "Red Fedora"], 202: [8, "Top Hat"], 203: [42, "Round Glasses"], 104: [11, "Old Shirt"], 301: [11, "New Shirt"], 106: [65, "Layered Tee"], 107: [67, "Jacket"],
  ...Object.fromEntries([41, 42, 43, 44, 45, 46, 47, 8, 8].map((t, i) => [401 + i, [t, "Filler " + (i + 1)]])), 500: [43, "Eleventh Scarf"] };
const asset = (id, extra = {}) => ({ id, name: ITEMS[id][1], assetType: { id: ITEMS[id][0], name: TYPES[ITEMS[id][0]] }, currentVersionId: id * 10, ...extra });
const START = () => [asset(101), asset(104), asset(106, { meta: { order: 10, version: 1 } }), asset(107, { meta: { order: 12, version: 1 } })];
const AV = { playerAvatarType: "R15", bodyColor3s: {}, scales: {}, assets: START(), emotes: [] };
const bound = (p, r, s) => ({ position: { xPosition: p, yPosition: p, zPosition: p }, rotation: { xRotation: r, yRotation: r, zRotation: r }, scale: { xScale: s, yScale: s, zScale: s } });
const RULES = { wearableAssetTypes: [[2, 1], [8, 3], [11, 1], [12, 1], [41, 1], [42, 1], [43, 1], [44, 1], [45, 1], [46, 1], [47, 1], [61, 0], [64, 1], [65, 1], [66, 1], [67, 1], [68, 1], [69, 1], [70, 1], [71, 1], [72, 1]].map(([id, maxNumber]) => ({ id, name: TYPES[id] ?? "T" + id, maxNumber })),
  accessoryRefinementTypes: [8, 42, 43, 44, 45, 46], accessoryRefinementLowerBounds: { Hat: bound(-0.25, -30, 0.8) }, accessoryRefinementUpperBounds: { Hat: bound(0.25, 30, 1.2) } };
const writes = []; let catalogPosts = 0, wearMode = "ok";
const leaks = [], errs = [];
const card = (id, type = "Asset", name = ITEMS[id]?.[1] ?? "Outfit " + id) => `<li class="list-item item-card seven-column"><div></div><div class="item-card-container remove-panel"><div class="item-card-link"><a class="item-card-thumb-container" data-item-name="${name}" data-availability-status="Available" onclick="(window.__native=window.__native||[]).push(${id})"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="${type}"><span class="thumbnail-2d-container"><img alt="" style="width:92px;height:92px;background:#ccc"></span></div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name">${name}</div></a></div></div></div></li>`;
const PAGE_HTML = `<!doctype html><title>Avatar</title><body style="font:16px sans-serif">
<div id="content"><div class="avatar-preview"><div class="thumbnail-holder" style="width:300px;height:300px;background:#eee"></div>
<div class="redraw-line text-secondary">Avatar isn't loading correctly? <a class="text-link" onclick="window.__redraws=(window.__redraws||0)+1">Redraw</a></div></div>
<div id="horizontal-tabs" class="rbx-tabs-horizontal"><ul class="nav nav-tabs"><li>Recent</li><li>Accessories</li></ul></div>
<ul class="item-cards-stackable" id="recent">${[101, 201, 202, 104, 301, 500].map((id) => card(id)).join("")}${card(9001, "Outfit", "My Outfit")}</ul></div></body>`;
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });

async function setup(page) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().url()); r.abort(); });
  await page.route("https://www.roblox.com/my/avatar**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: PAGE_HTML }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  // "Fix outfits with deleted items" (another feature, on by default) asks about the outfit card's picture
  await page.route(/thumbnails\.roblox\.com\/v1\/users\/outfits\?/, (r) => json(r, { data: [{ targetId: 9001, state: "Completed", imageUrl: "https://t0.rbxcdn.com/x.png" }] }));
  await page.route("https://avatar.roblox.com/v1/avatar-rules", (r) => json(r, RULES));
  await page.route("https://avatar.roblox.com/v2/avatar/avatar", (r) => json(r, AV));
  await page.route("https://catalog.roblox.com/v1/catalog/items/details", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok-catalog" });
    catalogPosts++;
    json(r, { data: req.postDataJSON().items.filter((i) => ITEMS[i.id]).map((i) => ({ id: i.id, itemType: "Asset", assetType: ITEMS[i.id][0], name: ITEMS[i.id][1] })) });
  });
  await page.route("https://avatar.roblox.com/v2/avatar/set-wearing-assets", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const rec = { csrf: !!req.headers()["x-csrf-token"], body: req.postDataJSON() };
    writes.push(rec);
    if (!rec.csrf) return json(r, {}, 403, { "x-csrf-token": "tok-avatar" });
    if (wearMode === "invalid") return json(r, { invalidAssets: [], invalidAssetIds: rec.body.assets.filter((a) => a.id === 202).map((a) => a.id), success: false });
    AV.assets = rec.body.assets.map((a) => ({ ...a, name: ITEMS[a.id]?.[1] ?? "Item " + a.id }));
    json(r, { invalidAssets: [], invalidAssetIds: [], success: true });
  });
}
const real = () => writes.filter((w) => w.csrf);
const lastIds = () => real().at(-1)?.body.assets.map((a) => a.id).sort((a, b) => a - b).join();
const native = (p) => p.evaluate(() => (window.__native ?? []).join());
const toast = async (p) => { await p.waitForSelector("[data-rx=grid-toast]", { timeout: 6000 }).catch(() => null); return p.evaluate(() => document.querySelector("[data-rx=grid-toast]")?.textContent ?? ""); };
const clickCard = (p, id) => p.click(`#recent .item-card-thumb[data-thumbnail-target-id="${id}"] img`);
const waitWrites = (p, n) => new Promise((res) => { const t0 = Date.now(); const tick = () => (real().length >= n || Date.now() - t0 > 6000 ? setTimeout(res, 250) : setTimeout(tick, 50)); tick(); });
const open = async (p) => { await p.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await p.waitForTimeout(600); };

try {
  await setSettings({ "avatar.aved": false }); // this file tests the direct-write grid hook + Advanced panel; the staged ROXTRA editor is test/e2e-aved.mjs
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  await setup(page);
  await open(page);
  check("load: nothing requested and no module fetched before a card is touched", catalogPosts === 0 && writes.length === 0);

  // 1. a second hat is ADDED (Recent tab grid)
  await clickCard(page, 201); await waitWrites(page, 1);
  check("2nd hat: one set-wearing-assets with BOTH hats (and everything else kept)", real().length === 1 && lastIds() === "101,104,106,107,201", lastIds());
  check("2nd hat: the write carries the CSRF token (handshake shared with the catalog POST)", real()[0]?.csrf === true);
  check("2nd hat: Roblox's own card handler did not run", (await native(page)) === "");
  check("2nd hat: toast 'Added — 2 hats worn'", (await toast(page)) === "Added — 2 hats worn", await toast(page));
  check("2nd hat: layered items keep their meta.order", JSON.stringify(real()[0].body.assets.filter((a) => a.meta).map((a) => [a.id, a.meta.order])) === "[[106,10],[107,12]]", JSON.stringify(real()[0].body.assets));
  await page.waitForTimeout(400);
  const marks = await page.$$eval("#recent li.item-card", (l) => l.map((x) => x.dataset.rxWorn ?? "-").join());
  check("check marks: 101, 201, 104 worn; others not; the outfit card untouched", marks === "1,1,0,1,0,0,-", marks);
  check("Roblox's Redraw was pressed once", (await page.evaluate(() => window.__redraws ?? 0)) === 1);
  check("catalog types fetched in one batch for the cards on screen", catalogPosts === 1, String(catalogPosts));

  // 2. clicking a worn hat removes only it
  await clickCard(page, 101); await waitWrites(page, 2);
  check("worn hat: removed, only it", lastIds() === "104,106,107,201", lastIds());
  check("worn hat: toast 'Taken off — 1 hat worn'", /^Taken off — 1 hat worn$/.test(await toast(page)), await toast(page));

  // 3. a shirt still replaces (after a ROXTRA change Roblox's editor state is stale, so ROXTRA plans it with Roblox's slot rule)
  await clickCard(page, 301); await waitWrites(page, 3);
  check("shirt: replaces the old shirt (one shirt in the list)", lastIds() === "106,107,201,301", lastIds());
  check("shirt: toast names the replaced shirt", /Added — 1 shirt worn \(replaced Old Shirt\)/.test(await toast(page)), await toast(page));

  // 4. outfit card: Roblox's job, untouched
  const n0 = real().length;
  await page.click(`#recent .item-card-thumb[data-thumbnail-target-id="9001"] img`); await page.waitForTimeout(500);
  check("outfit card: Roblox's handler ran, nothing sent", (await native(page)) === "9001" && real().length === n0, await native(page));

  // 5. over the limit: ten accessories worn, an eleventh shows the error and sends nothing
  AV.assets = [401, 402, 403, 404, 405, 406, 407, 408, 409].map((id) => asset(id)).concat(asset(201));
  const n1 = real().length;
  await clickCard(page, 500); await page.waitForTimeout(900);
  const t5 = await toast(page);
  check("over limit: error toast, nothing sent", real().length === n1 && /accessory limit reached \(10\)/.test(t5) && /Take one off first/.test(t5), t5);

  // 6. Roblox refuses (invalidAssetIds)
  AV.assets = START(); wearMode = "invalid";
  await clickCard(page, 202); await waitWrites(page, n1 + 1);
  const t6 = await toast(page);
  check("refused: clear error naming the item", /did not wear Top Hat/.test(t6), t6);
  wearMode = "ok";

  // 7. fresh page, nothing changed yet: a shirt click goes to Roblox (normal editor behaviour)
  await open(page); const n2 = real().length;
  await clickCard(page, 301); await page.waitForTimeout(900);
  check("fresh page: shirt click is Roblox's (native handler ran once, nothing sent by ROXTRA)", (await native(page)) === "301" && real().length === n2, await native(page));
  await page.screenshot({ path: path.join(OUT, "avatargrid-cards.png") });

  // 8. Advanced panel
  const adv = await page.$("[data-rx=advanced-btn]");
  const advPos = await page.evaluate(() => { const b = document.querySelector("[data-rx=advanced-btn]"); return { after: b?.parentElement?.previousElementSibling?.classList.contains("redraw-line"), cls: b?.className }; });
  check("Advanced: button right under the Redraw line, with the Redraw link's classes", !!adv && advPos.after && advPos.cls === "text-link", JSON.stringify(advPos));
  AV.assets = START(); const n3 = real().length;
  await page.click("[data-rx=advanced-btn]"); await page.waitForSelector("#rx-adv [data-rx=adv-item]", { timeout: 8000 });
  check("Advanced: worn list shows 4 items, opening sent nothing", (await page.$$("#rx-adv [data-rx=adv-item]")).length === 4 && real().length === n3);
  await page.fill("#rx-adv [data-rx=adv-ids]", "202, https://www.roblox.com/catalog/203/Round-Glasses 999999 https://www.roblox.com/bundles/77/x");
  await page.click("#rx-adv [data-rx=adv-wear]"); await waitWrites(page, n3 + 1);
  await page.waitForFunction(() => /Wearing/.test(document.querySelector("#rx-adv [role=status]")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => {});
  const st8 = await page.$eval("#rx-adv [role=status]", (e) => e.innerText);
  check("Wear by ID: one write with both new items on top of the 4 worn", lastIds() === "101,104,106,107,202,203", lastIds());
  check("Wear by ID: names + errors for the unknown id and the bundle", /Wearing Top Hat, Round Glasses/.test(st8) && /#999999: not found/.test(st8) && /Bundle 77/.test(st8), st8);
  await page.waitForTimeout(300);
  check("Wear by ID: list refreshed (6 rows)", (await page.$$("#rx-adv [data-rx=adv-item]")).length === 6);
  // remove
  await page.click('#rx-adv [data-rx=adv-item][data-id="203"] [data-rx=adv-remove]'); await waitWrites(page, n3 + 2);
  check("Remove: only that item comes off", lastIds() === "101,104,106,107,202", lastIds());
  // layered order: tee (inner) moves outward
  await page.waitForTimeout(300);
  await page.click('#rx-adv [data-rx=adv-item][data-id="106"] [data-rx=adv-out]'); await waitWrites(page, n3 + 3);
  const lw = real().at(-1).body.assets; const ord = (id) => lw.find((a) => a.id === id)?.meta?.order;
  check("Layer order: tee now drawn over the jacket, full layered meta", ord(106) > ord(107) && lw.find((a) => a.id === 106).meta.puffiness === 1, JSON.stringify(lw));
  // accessory adjust: hat 101, values clamped to the avatar-rules bounds
  await page.waitForTimeout(300);
  check("Adjust: offered for the hat, not for the shirt", !!(await page.$('#rx-adv [data-rx=adv-item][data-id="101"] [data-rx=adv-adjust-btn]')) && !(await page.$('#rx-adv [data-rx=adv-item][data-id="104"] [data-rx=adv-adjust-btn]')));
  await page.click('#rx-adv [data-rx=adv-item][data-id="101"] [data-rx=adv-adjust-btn]');
  await page.fill("#rx-adv [data-rx=adj-position-Y]", "0.1"); await page.fill("#rx-adv [data-rx=adj-rotation-Z]", "90"); await page.fill("#rx-adv [data-rx=adj-scale-X]", "1.1");
  const n4 = real().length;
  await page.click("#rx-adv [data-rx=adj-apply]"); await waitWrites(page, n4 + 1);
  const hat = real().at(-1).body.assets.find((a) => a.id === 101);
  check("Adjust: v2 set-wearing-assets meta position/rotation/scale, clamped (rotation 90 -> 30)", JSON.stringify(hat.meta) === JSON.stringify({ version: 1, position: { X: 0, Y: 0.1, Z: 0 }, rotation: { X: 0, Y: 0, Z: 30 }, scale: { X: 1.1, Y: 1, Z: 1 } }), JSON.stringify(hat));
  check("Advanced: no untrusted click can write (button.click() from the page)", await page.evaluate(async () => { const n = document.querySelectorAll("#rx-adv [data-rx=adv-remove]").length; document.querySelector("#rx-adv [data-rx=adv-remove]").click(); await new Promise((r) => setTimeout(r, 600)); return n; }) > 0 && real().length === n4 + 1);
  await page.screenshot({ path: path.join(OUT, "avatargrid-advanced.png") });

  // 9. settings off: no hook, no button
  await setSettings({ "avatar.gridMulti": false, "avatar.advanced": false });
  await open(page); const n5 = real().length;
  await clickCard(page, 201); await page.waitForTimeout(700);
  check("off: card click is Roblox's, no Advanced button", (await native(page)) === "201" && real().length === n5 && !(await page.$("[data-rx=advanced-btn]")));

  check("every Roblox request outside www was stubbed", leaks.length === 0, leaks.join(" "));
  check("every write carried the whole list to the one whitelisted endpoint (no other write route was hit)", real().every((w) => Array.isArray(w.body.assets)));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
