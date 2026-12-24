// A stand-in for /my/avatar and the avatar API with a memory: what is worn changes when a request says so. Markup from the owner's live page
// (2026-12-24: two floated columns, the items beside the tab row's box, that box one row high). Nothing reaches Roblox. Build first with open roots:
//   node build.mjs --test && RX_OUT=dist-test node test/avatar/<name>.browser.mjs
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { steps } from "../discover-chat/world.mjs";

export const ME = 10, PNG = "https://t0.rbxcdn.com/mock.png", GREY = "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter";
export const asset = (id, type, typeName, name) => ({ id, name, assetType: { id: type, name: typeName }, currentVersionId: id * 10 });
export const colors = (c = "FFCC99") => Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((p) => [`${p}Color3`, c]));
export const SCALES = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 };
const look = (id, name, assets) => ({ id, name, playerAvatarType: "R15", assets, bodyColor3s: colors(), scale: { ...SCALES }, outfitType: "Avatar" });
export const SHOP = [asset(13, 8, "Hat", "Red Cap"), asset(15, 8, "Hat", "Blue Cap"), asset(16, 41, "HairAccessory", "Brown Hair"), asset(50, 11, "Shirt", "Now Shirt"), asset(51, 11, "Shirt", "New Shirt"), asset(60, 65, "ShirtAccessory", "Layer One"), asset(61, 67, "JacketAccessory", "Layer Two"), asset(71, 61, "EmoteAnimation", "Wave"), asset(72, 61, "EmoteAnimation", "Dance")];
const bound = (p, r, s) => ({ position: { xPosition: p, yPosition: p, zPosition: p }, rotation: { xRotation: r, yRotation: r, zRotation: r }, scale: { xScale: s, yScale: s, zScale: s } });
const RULES = { wearableAssetTypes: [[2, "T-Shirt", 1], [8, "Hat", 3], [11, "Shirt", 1], [12, "Pants", 1], [41, "Hair Accessory", 1], [65, "Shirt Accessory", 1], [67, "Jacket Accessory", 1]].map(([id, name, maxNumber]) => ({ id, name, maxNumber })),
  accessoryRefinementTypes: [8], accessoryRefinementLowerBounds: { Hat: bound(-0.25, -30, 0.8) }, accessoryRefinementUpperBounds: { Hat: bound(0.25, 30, 1.2) },
  scales: Object.fromEntries([["height", 0.9, 1.05], ["width", 0.7, 1], ["head", 0.95, 1], ["proportion", 0, 1], ["bodyType", 0, 1]].map(([k, min, max]) => [k, { min, max, increment: 0.01 }])), bodyColorsPalette: [{ brickColorId: 194, hexColor: "#A3A2A5", name: "Medium stone grey" }] };
const TABS = ["Recent", "Avatars", "Body", "Makeup", "Clothing", "Accessories", "Backgrounds", "Animations"];
const card = (id, name, img, type) => `<li class="list-item item-card seven-column" onclick="window.worn=[...(window.worn||[]),${id}]"><div class="item-card-container"><div class="item-card-link"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="${type}"><span class="thumbnail-2d-container"><img src="${img}" alt=""></span></div></div><div class="item-card-name">${name}</div></div></li>`;

/** `cards`: [id, name, picture, "Asset" | "Outfit"]. `after`: page script. */
export const avatarPage = ({ me = ME, cards = [[13, "Red Cap", PNG, "Asset"], [15, "Blue Cap", PNG, "Asset"], [51, "New Shirt", PNG, "Asset"]], after = "" } = {}) => `<!doctype html><html><head><title>Avatar</title>${me ? `<meta name="user-data" data-userid="${me}" data-name="me">` : ""}<meta name="csrf-token" data-token="t"><style>
body{margin:0;font:16px/1.3 Arial,sans-serif;background:#121215;color:#d5d7dd}#content{width:970px;margin:0 auto;padding:12px 16px}#content::after{content:"";display:block;clear:both}
.left-wrapper-placeholder{float:left;width:300px;height:600px;margin-right:24px}.avatar-thumbnail{position:relative;width:300px;height:300px;background:#223}.thumbnail-holder{height:300px}.toggle-three-dee{position:absolute;right:8px;bottom:8px}.right-panel{float:left;width:600px}
.right-wrapper,.right-wrapper-placeholder{position:relative;z-index:10;height:39px}.scroller-new{position:absolute;top:0;right:0;width:24px;height:39px;background:#333}
.avatar-tabs-scroller{position:relative;width:600px}ul#horizontal-tabs{display:flex;flex-wrap:nowrap;overflow-x:hidden;width:600px;margin:0;padding:0;list-style:none}ul#horizontal-tabs>li{width:134px;flex:none}
.rbx-tab-heading{display:block;height:39px;line-height:39px;padding:0 12px;cursor:pointer}.item-cards-stackable{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0}.item-card,.item-card-thumb{width:126px}.item-card-thumb{height:126px}.item-card img{width:100%;height:100%;display:block}</style></head>
<body class="rbx-body dark-theme"><div id="content"><div id="avatar-react-container"><div><div class="avatar-editor-header">Avatar Editor</div><div class="left-wrapper-placeholder"><div class="left-wrapper"><div class="section-content remove-panel"><div class="avatar-back"><div class="avatar-thumbnail"><div id="UserAvatar" class="thumbnail-holder">Roblox picture</div><button class="toggle-three-dee">3D</button></div></div></div>
<div class="redraw-avatar"><button onclick="window.redraws=(window.redraws||0)+1">Redraw</button></div></div></div>
<div class="right-panel seven-column"><div class="right-wrapper-placeholder"><div class="right-wrapper"><div class="tab-wrapper"><div class="rbx-tabs-horizontal avatar-tabs-scroller"><ul id="horizontal-tabs" class="nav nav-tabs">${TABS.map((t, i) => `<li id="tab-${i}" class="rbx-tab${i ? "" : " active"}"><a class="rbx-tab-heading" href="#t${i}"><span>${t}</span></a></li>`).join("")}</ul><div class="scroller-new next" role="button">›</div></div></div></div></div>
<div class="tab-content rbx-tab-content"><div><ul class="breadcrumb-container">Recent › Recently Added</ul></div><div class="tab-pane active"><div id="avatar-items-container"><div class="avatar-item-list"><ul class="item-cards-stackable">${cards.map((c) => card(...c)).join("")}</ul></div></div></div></div></div></div></div></div><script>${after}</script></body></html>`;

const url = (q) => new URL(q.url()), body = (q) => JSON.parse(q.postData() ?? "{}"), named = (a) => ({ ...(SHOP.find((x) => x.id === a.id) ?? asset(a.id, 8, "Hat", `Item ${a.id}`)), ...(a.meta ? { meta: a.meta } : {}) });
/** Roblox's side. `sent`: every request that could change something, in order. `fail`: answer the next change with this. */
export function world(over = {}) {
  const w = { me: ME, sent: [], reads: [], fail: null, broken: new Set(), gone: new Set(),
    worn: { playerAvatarType: "R15", bodyColor3s: colors(), scales: { ...SCALES }, assets: [SHOP[0], SHOP[3]], emotes: [{ assetId: 71, assetName: "Wave", position: 1 }] },
    outfits: [look(2001, "Beach look", [SHOP[1], SHOP[4]]), look(2002, "Old look", [SHOP[0], SHOP[3]])], thumbs: [], ...over };
  const write = (word, run) => (q) => {
    const b = body(q); w.sent.push([word, b]);
    if (w.fail) { const f = w.fail; w.fail = null; return f; }
    return { json: run(b, q) ?? { success: true, invalidAssetIds: [] } };
  };
  const states = (param, bad) => (q) => ({ json: { data: (url(q).searchParams.get(param) ?? "").split(",").filter(Boolean).map((id) => bad.has(Number(id)) ? { targetId: Number(id), state: "Blocked", imageUrl: "" } : { targetId: Number(id), state: "Completed", imageUrl: PNG }) } });
  w.routes = (more = {}) => ({ ...more,
    "https://users.roblox.com/v1/users/authenticated": () => (w.me ? { json: { id: w.me, name: "me", displayName: "Me" } } : { status: 401 }),
    "https://avatar.roblox.com/v2/avatar/avatar": () => { w.reads.push("worn"); return { json: w.worn }; },
    "https://avatar.roblox.com/v1/avatar-rules": RULES,
    "https://avatar.roblox.com/v2/avatar/set-wearing-assets": write("wear", (b) => { w.worn = { ...w.worn, assets: b.assets.map(named) }; }),
    "https://avatar.roblox.com/v2/avatar/set-body-colors": write("colors", (b) => { w.worn = { ...w.worn, bodyColor3s: b }; }),
    "https://avatar.roblox.com/v1/avatar/set-scales": write("scales", (b) => { w.worn = { ...w.worn, scales: b }; }),
    "https://avatar.roblox.com/v1/avatar/set-player-avatar-type": write("type", (b) => { w.worn = { ...w.worn, playerAvatarType: b.playerAvatarType }; }),
    "https://avatar.roblox.com/v3/outfits/create": write("create", (b) => { w.outfits.push(look(3000 + w.outfits.length, b.name, b.assets.map(named))); }),
    "https://avatar.roblox.com/v4/avatar?selectionTypes=4": () => ({ json: { avatarConfigurations: { thumbnailCustomizations: w.thumbs } } }),
    "https://avatar.roblox.com/v4/avatar": write("v4", (b) => { const c = b.avatarDefinition.updateAvatarConfig; if (c.emoteRequestModels) w.worn = { ...w.worn, emotes: c.emoteRequestModels.map((e) => ({ ...e, assetName: named({ id: e.assetId }).name })) }; if (c.thumbnailCustomizationModels) w.thumbs = c.thumbnailCustomizationModels; return { success: true }; }),
    "https://avatar.roblox.com/v2/avatar/users/*/outfits*": () => { w.reads.push("outfits"); return { json: { data: w.outfits.map(({ id, name }) => ({ id, name, isEditable: true, outfitType: "Avatar" })), paginationToken: "" } }; },
    "https://avatar.roblox.com/v3/outfits/*/details": (q) => { const o = w.outfits.find((x) => x.id === Number(/outfits\/(\d+)/.exec(q.url())[1])); return o ? { json: o } : { status: 404, json: { errors: [{ code: 1, message: "Not found" }] } }; },
    "https://avatar.roblox.com/v3/outfits/*": write("replace", (b, q) => { const id = Number(/outfits\/(\d+)/.exec(q.url())[1]); w.outfits = w.outfits.map((o) => (o.id === id ? look(id, o.name, b.assets.map(named)) : o)); }),
    "https://avatar.roblox.com/v1/avatar/render": { state: "Completed", imageUrl: "https://t0.rbxcdn.com/repaired.png" },
    "https://avatar.roblox.com/v1/avatar-inventory*": (q) => { const ask = url(q).searchParams, kinds = [...ask].filter(([k]) => k.endsWith("ItemSubType")).map(([, v]) => Number(v)); w.reads.push(`owned ${kinds}`); return { json: { avatarInventoryItems: SHOP.filter((a) => kinds.includes(a.assetType.id)).slice(0, ask.get("sortOption") === "recentEquipped" ? 3 : 99).map((a) => ({ itemId: a.id, itemName: a.name, itemCategory: { itemType: 1, itemSubType: a.assetType.id } })), nextPageToken: "" } }; },
    "https://catalog.roblox.com/v1/catalog/items/details": (q) => ({ json: { data: (body(q).items ?? []).map((i) => ({ id: i.id, itemType: "Asset", name: named(i).name, assetType: named(i).assetType.id, price: 10, creatorName: "Maker" })) } }),
    "https://thumbnails.roblox.com/v1/users/outfits?*": states("userOutfitIds", w.broken), "https://thumbnails.roblox.com/v1/assets?*": states("assetIds", w.gone), "https://thumbnails.roblox.com/*": states("userIds", new Set()),
    "https://t0.rbxcdn.com/*": {}, "https://tr.rbxcdn.com/*": {} });
  return w;
}
export const ids = (assets) => assets.map((a) => a.id).sort((a, b) => a - b).join();
export async function until(page, what, test, ms = 6000) { for (let t = 0; t < ms; t += 100) { if (await test()) return; await page.waitForTimeout(100); } assert.fail(`not in ${ms} ms: ${what}`); }
/** The confirm window: its lines, and a real press once its button wakes up. */
export const asked = (page) => page.getByRole("alertdialog");
export const yes = async (page, name) => { await asked(page).waitFor(); await asked(page).getByRole("button", { name }).click(); };

/** Opens the built extension and runs the checks. A failed check does not stop the script; a stop ends only its `step(name, run)`. `avatar.studio` is off: these are the tools around Roblox's own editor. */
export async function run(name, settings, checks) {
  const b = await openBrowser({ settings: { "avatar.studio": false, ...settings } });
  b.ctx.setDefaultTimeout(6000); b.ctx.setDefaultNavigationTimeout(15_000);
  let n = 0, bad = 0;
  const check = (what, ok, more = "") => { n++; if (!ok) bad++; console.log(`${ok ? "PASS" : "FAIL"} ${what}`, ok ? "" : typeof more === "string" ? more : JSON.stringify(more)); };
  const step = steps(check, () => b.ctx.pages().at(-1)); // the page opened last
  try {
    await step(name, () => checks(b, check, step));
    const writes = b.leaks.filter((l) => !/^(GET|OPTIONS) /.test(l) && /avatar\.roblox\.com/.test(l));
    check("no change was asked for without a mock", !writes.length, writes);
    console.log(bad ? `FAIL ${name}: ${bad} of ${n} checks` : `PASS ${name}: ${n} checks`);
    if (bad) process.exitCode = 1;
  } finally { await b.close(); }
}
