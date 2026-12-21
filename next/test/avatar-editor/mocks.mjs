// A stand-in Roblox for the full editor in a real browser: /my/avatar, what is worn (with a memory), lists, and item files so the 3D engine draws a body
// and two hats. The files are made here; meshes are the renderer's own head mesh. Nothing reaches Roblox.
//   node next/build.mjs --test && RX_OUT=dist-next-test node next/test/avatar-editor/<name>.browser.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { openBrowser } from "../browser.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist-next-test", "chrome");
export const ME = 10, ITEMS = { 101: [8, "Hat", "Cool Cap"], 201: [8, "Hat", "Red Fedora"], 104: [11, "Shirt", "Old Shirt"] };
const one = (id, meta) => ({ id, name: ITEMS[id]?.[2] ?? `Item ${id}`, assetType: { id: ITEMS[id]?.[0] ?? 8, name: ITEMS[id]?.[1] ?? "Hat" }, currentVersionId: id * 10, ...(meta ? { meta } : {}) });
const PARTS = ["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"], colors = Object.fromEntries(PARTS.map((p) => [`${p}Color3`, "#FFCC99"])), SCALES = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 };
const bound = (p, r, s) => ({ position: { xPosition: p, yPosition: p, zPosition: p }, rotation: { xRotation: r, yRotation: r, zRotation: r }, scale: { xScale: s, yScale: s, zScale: s } });
const RULES = { playerAvatarTypes: ["R6", "R15"], scales: Object.fromEntries([["height", 0.9, 1.05], ["width", 0.7, 1], ["head", 0.95, 1], ["proportion", 0, 1], ["bodyType", 0, 1]].map(([k, min, max]) => [k, { min, max, increment: 0.01 }])),
  wearableAssetTypes: [[8, "Hat", 10], [11, "Shirt", 1], [12, "Pants", 1], [41, "Hair Accessory", 10]].map(([id, name, maxNumber]) => ({ id, name, maxNumber })), bodyColorsPalette: [{ brickColorId: 125, hexColor: "#EAB892", name: "Light orange" }, { brickColorId: 21, hexColor: "#C4281C", name: "Bright red" }],
  accessoryRefinementTypes: [8, 41], accessoryRefinementLowerBounds: { Hat: bound(-0.25, -30, 0.8) }, accessoryRefinementUpperBounds: { Hat: bound(0.25, 30, 1.2) } };
const cf = (x, y, z) => `<X>${x}</X><Y>${y}</Y><Z>${z}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22>`, v3 = (n, a, b, c) => `<Vector3 name="${n}"><X>${a}</X><Y>${b}</Y><Z>${c}</Z></Vector3>`;
const HAT = (name, color) => `<roblox version="4"><Item class="Accessory" referent="R1"><Properties><string name="Name">${name}</string><CoordinateFrame name="AttachmentPoint">${cf(0, 0, 0)}</CoordinateFrame></Properties><Item class="Part" referent="R2"><Properties><string name="Name">Handle</string><CoordinateFrame name="CFrame">${cf(0, 5, 0)}</CoordinateFrame>${v3("size", 1.2, 0.6, 1.2)}<Color3uint8 name="Color3uint8">${color}</Color3uint8></Properties>
<Item class="SpecialMesh" referent="R3"><Properties><string name="Name">Mesh</string><token name="MeshType">0</token><Content name="MeshId"><null></null></Content><Content name="TextureId"><null></null></Content>${v3("Scale", 1.2, 0.6, 1.2)}${v3("Offset", 0, 0, 0)}${v3("VertexColor", 1, 1, 1)}</Properties></Item><Item class="Attachment" referent="R4"><Properties><string name="Name">HatAttachment</string><CoordinateFrame name="CFrame">${cf(0, -0.3, 0)}</CoordinateFrame></Properties></Item></Item></Item></roblox>`;
/** The default movements the engine asks for: nothing plays. Every other file is a body part. */
const MOVES = new Set([507765000, 507765644, 507766388, 507766666, 507767968, 507768375, 855766176, 855781078, 913376220, 913384386, 913402848, 11600209531, 14366558676]);
const PAGE = (w) => `<!doctype html><html><head><title>Avatar</title>${w.shown ? `<meta name="user-data" data-userid="${w.shown}" data-name="tester">` : ""}<style>body{margin:0;font:16px sans-serif;background:#121215;color:#d5d7dd}#content{max-width:1260px;margin:0 auto;padding:0 0 60px}
#chat-container{position:fixed;right:6px;bottom:0;width:260px;height:40px;background:#444;z-index:1060}</style></head><body class="rbx-body ${w.light ? "light-theme" : "dark-theme"}"><div id="header" style="height:56px"></div><div class="content"><div id="content"><div id="avatar-react-container"><h1>Avatar Editor</h1><p data-mock="roblox">Roblox's own editor</p></div></div></div><div id="chat-container"></div><script>${w.script}</script></body></html>`;

/** `w.shown`: the account the page was drawn for. `w.me`: who is signed in. `w.sent`: every change that arrived. `w.next`: the next change is answered with this. */
export async function openEditorPage(over = {}, settings = {}) {
  const b = await openBrowser({ settings, ext: EXT }), w = { shown: ME, me: ME, light: false, script: "", worn: { playerAvatarType: "R15", bodyColor3s: colors, scales: SCALES, assets: [one(101)] }, bg: 0, outfits: [], emotes: [], broken: false, sent: [], next: null, ...over };
  const head = fs.readFileSync(path.join(EXT, "avatar/assets/rbxasset/avatar/heads/head.mesh"));
  await b.ctx.route(/^https?:/, async (r) => {
    const q = r.request(), u = new URL(q.url()), p = u.host.split(".")[0] + u.pathname, method = q.method(), json = (body, status = 200) => r.fulfill({ status, headers: { "content-type": "application/json", "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "*" }, body: JSON.stringify(body) });
    if (method === "OPTIONS") return json({}, 204);
    if (u.host === "www.roblox.com" && q.resourceType() === "document") return r.fulfill({ contentType: "text/html", body: PAGE(w) });
    if (u.host === "c0.rbxcdn.com") { const id = Number(u.pathname.slice(1)); return r.fulfill({ headers: { "access-control-allow-origin": "*", "content-type": "application/octet-stream" }, body: id === 101 ? HAT("Cool Cap", 4294901760) : id === 201 ? HAT("Red Fedora", 4278190335) : MOVES.has(id) ? '<roblox version="4"></roblox>' : head }); }
    if (u.host.endsWith("rbxcdn.com")) return r.fulfill({ contentType: "image/svg+xml", headers: { "access-control-allow-origin": "*" }, body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#5b7fa6"/></svg>' });
    if (p === "users/v1/users/authenticated") return w.me ? json({ id: w.me, name: "tester", displayName: "Tester" }) : json({}, 401);
    if (method !== "GET" && !["catalog/v1/catalog/items/details", "thumbnails/v1/batch", "avatar/v1/avatar/render"].includes(p)) {
      const body = JSON.parse(q.postData() || "{}");
      w.sent.push({ method, path: p, body });
      const a = w.next; w.next = null;
      if (a) return a === "lost" ? r.abort() : json(a.json ?? {}, a.status);
      if (p === "avatar/v4/avatar" && method === "PATCH") {
        const t = body.updateTypes, m = body.avatarDefinition.updateAvatarModel, c = body.avatarDefinition.updateAvatarConfig;
        if (t.includes("UpdateAssets")) w.worn = { ...w.worn, assets: m.assets.map((x) => one(x.id, x.meta)) };
        if (t.includes("UpdateScales")) w.worn = { ...w.worn, scales: m.scale };
        if (t.includes("UpdateAvatarType")) w.worn = { ...w.worn, playerAvatarType: m.playerAvatarType };
        if (t.includes("UpdateBodyColors")) w.worn = { ...w.worn, bodyColor3s: Object.fromEntries(Object.entries(m.bodyColors).map(([k, v]) => [`${k}3`, v])) };
        if (t.includes("UpdateBackground")) w.bg = c.backgroundRequestModel.id;
        return json({ success: true });
      }
      if (p === "avatar/v4/outfits/create") { w.outfits.push({ id: 3001 + w.outfits.length, name: body.outfitDefinition.updateOutfitModel.name }); return json({ success: true, id: 3001 }); }
      b.leaks.push(`${method} ${p}`); return json({ errors: [{ code: 0 }] }, 404);
    }
    if (p === "avatar/v2/avatar/avatar") return w.broken ? json({ errors: [{ code: 0 }] }, 500) : json(w.worn);
    if (p === "avatar/v4/avatar") return json({ avatarConfigurations: { background: { backgroundAsset: { id: w.bg } }, thumbnailCustomizations: [], emotes: w.emotes } });
    if (p === "avatar/v1/avatar-rules") return json(RULES);
    if (p === "avatar/v1/emotes") return json(w.emotes);
    if (p === "avatar/v1/avatar-inventory") return json({ avatarInventoryItems: /outfit/i.test(u.search) ? w.outfits.map((o) => ({ itemId: o.id, itemName: o.name, itemCategory: { itemType: 2, itemSubType: 3 } })) : Object.keys(ITEMS).map((id) => ({ itemId: Number(id), itemName: ITEMS[id][2], itemCategory: { itemType: 1, itemSubType: ITEMS[id][0] } })), nextPageToken: null });
    if (p === "catalog/v1/search/navigation-menu-items") return json({ categories: [{ name: "Clothing", category: "Clothing", taxonomy: "abc", subcategories: [{ name: "Shirts", taxonomy: "abd" }] }] });
    if (p === "catalog/v1/catalog/items/details") return json({ data: (JSON.parse(q.postData() || "{}").items ?? []).filter((i) => ITEMS[i.id]).map((i) => ({ id: i.id, itemType: "Asset", assetType: ITEMS[i.id][0], name: ITEMS[i.id][2], price: 5, creatorName: "Maker" })) });
    if (/^inventory\/v1\/users\/\d+\/items\/Asset\/\d+\/is-owned$/.test(p)) return json(true);
    if (u.host === "thumbnails.roblox.com") return json({ data: (u.searchParams.get("userIds") ?? u.searchParams.get("assetIds") ?? "").split(",").filter(Boolean).map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: "https://tr.rbxcdn.com/x/150/150/Avatar/Png" })) });
    if (p === "assetdelivery/v2/asset") return json({ locations: [{ assetFormat: "source", location: `https://c0.rbxcdn.com/${u.searchParams.get("id")}` }] });
    b.leaks.push(`${method} ${p}`);
    return json({ errors: [{ code: 0, message: "not mocked" }] }, 404);
  });
  return { ...b, w, async open(address = "/my/avatar") {
    const page = await b.ctx.newPage();
    page.setDefaultTimeout(15_000); page.on("pageerror", (e) => b.errors.push(String(e)));
    await page.goto("https://www.roblox.com" + address);
    return page;
  } };
}
export const until = async (what, test, ms = 20_000) => { for (const end = Date.now() + ms; ;) { if (await test()) return; if (Date.now() > end) assert.fail(`not in ${ms} ms: ${what}`); await new Promise((r) => setTimeout(r, 100)); } };
export const frameOf = (page) => page.frames().find((f) => f.url().includes("/avatar/page/index.html"));
/** The editor is open and the avatar has been read. */
export async function ready(page) {
  await page.waitForSelector("#rx-avapp[data-state=ready]", { state: "attached", timeout: 30_000 });
  const f = frameOf(page);
  await until("the avatar is read", () => f.getByText("Everything is saved").isVisible().catch(() => false));
  return f;
}
export const robloxShown = (page) => page.evaluate(() => { const e = document.getElementById("avatar-react-container"); return !!e && getComputedStyle(e).display !== "none"; });
export async function checks(name, run) {
  let n = 0;
  const check = (what, ok, more = "") => { n++; assert.ok(ok, `${what} ${typeof more === "string" ? more : JSON.stringify(more)}`); console.log(`PASS ${what}`); };
  await run(check);
  console.log(`PASS ${name}: ${n} checks`);
}
