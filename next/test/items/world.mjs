// A stand-in Roblox for the item pages' browser checks: the pages' own containers, and an answer for everything the item pages ask.
// Build first with open roots: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/items/<name>.browser.mjs
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { patient } from "./old.mjs";

const DAY = 86_400_000, ago = (days) => new Date(Date.now() - days * DAY).toISOString();
export const ME = 10;
export const head = (me = ME) => `<!doctype html><html><head><title>Blue hat - Roblox</title>${me ? `<meta name="user-data" data-userid="${me}" data-name="Tester">` : ""}<meta name="csrf-token" data-token="t">
  <style>body{margin:0;font:16px sans-serif;background:#101114;color:#e6e6e6}.item-details-thumbnail-container{position:relative;width:420px;height:420px;background:#36f}.row-label{display:inline-block;width:120px}</style></head>`;
/** `limited`: with Roblox's chart, owned items and resellers. */
export const itemPage = ({ me = ME, limited = false, three = false } = {}) => `${head(me)}<body class="rbx-body dark-theme"><div id="content"><div id="item-details-container">
  <div class="item-name-container"><div class="item-details-name-row"><h1>Blue hat</h1></div><div class="right"><button>Cart</button></div></div>
  <div class="item-details-thumbnail-container"><span class="thumbnail-2d-container">picture</span>${three ? '<button class="enable-three-dee">3D</button>' : ""}</div>
  <div id="item-details"><div class="clearfix item-info-row-container"><div class="row-label">Created</div><span class="text">Dec 5, 2025</span></div><div class="clearfix item-info-row-container toggle-target"><div class="row-label">Description</div><span>Text</span></div></div></div>
  ${limited ? '<div id="asset-resale-data-container" data-is-bundle="false" data-asset-type="8"><div id="price-chart" style="height:200px">chart</div><div id="own"><h2>Owned Items</h2></div><div id="sell"><h2>Resellers</h2></div></div>' : ""}
  <div style="height:1500px"></div></div></body></html>`;

export const hat = { id: 5, itemType: "Asset", name: "Blue hat", assetType: 8, price: 100, lowestPrice: 100, priceStatus: "Buyable", taxonomy: [], itemRestrictions: [] };
export const limited = { ...hat, price: null, lowestPrice: 900, lowestResalePrice: 900, itemRestrictions: ["Collectible"], collectibleItemId: "11111111-2222-3333-4444-555555555555", totalQuantity: 5000, owned: true };
const points = (value, spread) => Array.from({ length: 180 }, (_, i) => ({ value: value + (i % 5) * spread, date: ago(i + 1) }));
/** Every question the item pages ask, with its answer. `more` wins. */
export const routes = (item = hat, more = {}) => ({ ...more, ...Object.fromEntries(Object.entries(usual(item)).filter(([url]) => !(url in more))) }); // the first match answers
const usual = (item) => ({
  [`https://catalog.roblox.com/v1/catalog/items/${item.id}/details*`]: item,
  "https://catalog.roblox.com/v1/catalog/items/details": async (q) => ({ json: { data: q.postDataJSON().items.map((i) => ({ ...hat, ...i, name: `Item ${i.id}`, price: 60, lowestPrice: 60 })) } }),
  "https://catalog.roblox.com/v1/assets/5/bundles*": { data: [{ id: 22, name: "Winter", items: [1, 2], product: { priceInRobux: 250, isForSale: true } }] },
  "https://economy.roblox.com/v2/assets/*/details": { Name: "Blue hat", AssetTypeId: 8, Sales: 420, Created: ago(100), Updated: ago(10), Creator: { CreatorType: "User", CreatorTargetId: ME } },
  "https://itemconfiguration.roblox.com/v1/items/price-floor*": { priceFloor: 70 },
  "https://apis.roblox.com/marketplace-sales/v1/item/*/resale-data": { recentAveragePrice: 1000, priceDataPoints: points(950, 10), volumeDataPoints: points(3, 1) },
  "https://apis.roblox.com/marketplace-items/v1/items/details": [{}],
  "https://games.roblox.com/v1/games?*": { data: [{ id: 55, rootPlaceId: 88, name: "Hat shop" }] },
  "https://avatar.roblox.com/v1/avatar-inventory*": { avatarInventoryItems: [{ itemId: 5, acquisitionTime: ago(400), lastEquipTime: ago(3) }] },
  "https://friends.roblox.com/v1/users/10/friends*": { data: [{ id: 15, name: "", displayName: "" }, { id: 16, name: "Other", displayName: "Other" }] },
  "https://inventory.roblox.com/v1/users/15/items/*": true,
  "https://inventory.roblox.com/v1/users/16/items/*": async () => ({ status: 403, json: { errors: [] } }),
  "https://users.roblox.com/v1/users": { data: [{ id: 15, name: "SecretFriend", displayName: "SecretFriend" }] },
  "https://thumbnails.roblox.com/v1/assets?*": { data: [] },
});

/** Only the item pages' settings matter here: the 3D view would load a viewer in every check. */
export async function run(name, settings, checks) {
  const b = await openBrowser({ settings: { "item3d.enabled": false, "notify.items": false, ...settings } });
  patient(b.ctx);
  let n = 0; const failed = [];
  const check = (what, ok, more = "") => { n++; if (ok) return console.log(`PASS ${what}`); failed.push(what); console.log(`FAIL ${what} ${typeof more === "string" ? more : JSON.stringify(more)}`); };
  /** A part whose failure doesn't stop the next one. */
  const part = async (what, test) => { try { await test(); } catch (e) { check(`${what}: ran to its end`, false, e.stack); } };
  try {
    await part(name, () => checks(b, check, part));
    const writes = b.leaks.filter((l) => !/^(GET|OPTIONS) /.test(l) && /purchase|wear|set-|delete/i.test(l));
    assert.deepEqual(writes, [], "nothing on the account was changed");
    console.log(`${failed.length ? `SOME FAILED (${failed.length})` : "PASS"} ${name}: ${n} checks. Not mocked, so refused: ${b.leaks.length}`); for (const l of new Set(b.leaks)) console.log(`  ${l}`);
  } finally { await b.close(); }
  if (failed.length) process.exitCode = 1;
}
export const stored = (b, key) => b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
/** The labels of the card's visible rows, top to bottom. */
export const rows = (page) => page.evaluate(() => [...(document.querySelector("#rx-item")?.shadowRoot.querySelectorAll("section>div") ?? [])].filter((d) => d.checkVisibility()).map((d) => d.querySelector("b")?.textContent ?? "Market"));
/** The words someone sees in a part of the card: innerText of the part itself leaves out what is in its shadow root. */
export const seen = async (part) => (await part.evaluate((e) => [...(e.shadowRoot?.children ?? [])].map((x) => x.innerText ?? "").join(" "))).replace(/\s+/g, " ");
/** Fails when the wait ends without it. */
export const until = async (page, what, test, ms = 10_000) => { const end = Date.now() + ms; for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error(`Never happened: ${what}`); await page.waitForTimeout(100); } };
