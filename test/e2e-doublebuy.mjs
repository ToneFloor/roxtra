// Never pay twice for one item (Copy outfit and Quick buy): an ownership read that fails or answers oddly buys nothing, and a payment
// without a clear answer blocks that item for that account until a later ownership read settles it (window reopened, page reloaded,
// second tab, other account). MOCK ONLY: every Roblox request is answered here; anything else is recorded as a leak and refused.
// Run: RX_OUT=<dir> npm run build && RX_OUT=<dir> node test/e2e-doublebuy.mjs   (SHOTS=<dir> for a screenshot)
// Parts that can run side by side: node test/e2e-doublebuy.mjs read | lost | broken | quick   (none = all)
import path from "node:path";
import { launchTempContext } from "./temp-profile.mjs";
import { routeProfiles } from "./fixtures/profile.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const ctx = await launchTempContext("rx-db-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const PART = process.argv[2], part = (p) => !PART || PART === p;
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NAMES = { 1002: "Plaid Shirt", 1003: "Cargo Pants" }, SHOP = { 1002: 5, 1003: 8 }, SHIRT = uuid(1002), PANTS = uuid(1003);
const wear = Object.keys(NAMES).map((id) => ({ id: Number(id), name: NAMES[id], assetType: { id: 11, name: "Shirt" }, currentVersionId: 1 }));
const color = { headColor3: "F8D95C", torsoColor3: "1B2A35", rightArmColor3: "F8D95C", leftArmColor3: "F8D95C", rightLegColor3: "1B2A35", leftLegColor3: "1B2A35" };
const TARGET = { scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, playerAvatarType: "R15", bodyColor3s: color, assets: wear, emotes: [] };
const econ = (id) => ({ AssetId: id, ProductId: 9000 + id, Name: NAMES[id], Creator: { Name: "Roblox", CreatorType: "User", CreatorTargetId: 1 }, PriceInRobux: SHOP[id], IsForSale: true, SaleLocation: { SaleLocationType: 5 }, CollectibleItemId: uuid(id), CollectibleProductId: uuid(5000 + id) });
const card = (id) => `<div class="catalog-item-container"><div class="item-card-container"><a class="item-card-link" href="/catalog/${id}/x"><div class="item-card-thumb-container" style="position:relative;width:170px;height:170px"></div></a><div class="item-card-price"><span class="text-robux-tile">${SHOP[id]}</span></div></div></div>`;

// ownedAnswer: null = the truth, else what the ownership read answers. lose: these purchases get no answer (or a 500).
const S = { uid: 10, owned: new Set(), ownedAnswer: null, lose: new Map(), sent: [], leaks: [] };
await routeProfiles(ctx);
await ctx.route(/^https:\/\/www\.roblox\.com\/catalog$/, (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><html><head></head><body class="light-theme">${card(1002)}${card(1003)}</body></html>` }));
await ctx.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, async (r) => {
  const q = r.request(), u = new URL(q.url()), p = u.pathname;
  if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (p === "/v1/users/authenticated") return json(r, { id: S.uid, name: "viewer", displayName: "viewer" });
  if (p === "/v1/users/42") return json(r, { id: 42, name: "target", displayName: "Target" });
  if (p === "/v2/avatar/users/42/avatar" || p === "/v1/users/42/avatar") return json(r, TARGET);
  if (p === "/v1/catalog/items/details") return json(r, { data: JSON.parse(q.postData()).items.map((i) => ({ id: i.id, itemType: "Asset", name: NAMES[i.id], price: SHOP[i.id] })) });
  if (/\/is-owned$/.test(p)) return S.ownedAnswer ? S.ownedAnswer(r) : json(r, S.owned.has(Number(/(\d+)\/is-owned/.exec(p)[1])));
  if (/\/currency$/.test(p)) return json(r, { robux: 1000 });
  if (/^\/v2\/assets\/\d+\/details$/.test(p)) return json(r, econ(Number(p.split("/")[3])));
  if (/\/purchase-item$/.test(p)) {
    const id = JSON.parse(q.postData()).collectibleItemId; S.sent.push(id);
    if (S.lose.has(id)) return S.lose.get(id)(r);
    S.owned.add(Number(id.slice(-12)));
    return json(r, { purchased: true, purchaseResult: "Purchase transaction success.", pending: false });
  }
  if (/purchase/.test(p)) S.leaks.push(p);
  return json(r, {}, 404);
});
const lost = (r) => r.abort("connectionreset"), broken = (r) => json(r, { errors: [{ code: 0, message: "Internal" }] }, 500);

try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
  for (let i = 0; i < 50 && !ctx.pages().some((x) => x.url().includes("options.html")); i++) await new Promise((ok) => setTimeout(ok, 100)); // the install page takes over an empty tab
  const forget = async () => { S.sent = []; S.owned.clear(); S.lose.clear(); S.ownedAnswer = null; await sw.evaluate(async () => { const all = await chrome.storage.local.get(null); await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("rx.pay."))); }); };
  /** As if the unclear payment was sent 11 minutes earlier. */
  const later = () => sw.evaluate(async () => { const all = await chrome.storage.local.get(null); await chrome.storage.local.set(Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith("rx.pay.")).map(([k, v]) => [k, typeof v === "number" ? v - 11 * 60_000 : { done: v.done - 11 * 60_000 }]))); });
  const tab = async () => {
    const page = await ctx.newPage();
    await page.addInitScript((uid) => {
      const add = () => { if (!document.head) return false; const m = document.createElement("meta"); m.name = "user-data"; m.setAttribute("data-userid", String(uid)); m.setAttribute("data-name", "viewer"); document.head.append(m); return true; };
      if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
    }, S.uid);
    return page;
  };
  const open = async (page) => { await page.click("#rx-wear [data-rx=copy-outfit]"); await page.waitForSelector("[data-rx=co-totals]", { timeout: 15000 }); };
  const load = async (page) => { await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-wear [data-rx=copy-outfit]", { timeout: 15000 }); await open(page); };
  const reopen = async (page) => { await page.waitForSelector("#rx-confirm-bg", { state: "detached" }); await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".rx-co-ov"), null, { timeout: 4000 }); await open(page); };
  /** What the window offers now (from its buy confirm, cancelled), and the state words of every line. */
  const offered = async (page) => {
    if (await page.isDisabled("[data-rx=co-buy]")) return "nothing";
    await page.click("[data-rx=co-buy]"); await page.waitForSelector("#rx-confirm");
    const keys = await page.$$eval("#rx-confirm input[data-key]", (l) => l.map((i) => i.dataset.key).join());
    await page.click("#rx-confirm .rx-cf-no"); await page.waitForSelector("#rx-confirm", { state: "detached" });
    return keys;
  };
  const said = (page, id) => page.textContent(`[data-rx=co-items] [data-key="Asset:${id}"] .rx-co-st`);
  const buy = async (page) => {
    await page.click("[data-rx=co-buy]"); await page.waitForSelector("#rx-confirm"); await page.click("#rx-confirm .rx-cf-yes");
    await page.waitForSelector("[data-rx=co-wearnow]", { timeout: 15000 });
    return page.textContent(".rx-co-prog .rx-co-g");
  };

  // ── 1. the ownership read fails or answers oddly right before the purchase ──
  let page = await tab();
  if (part("read")) for (const [name, answer] of [["HTTP 500", broken], ["rate limited", (r) => json(r, {}, 429)], ["no answer", lost], ["{}", (r) => json(r, {})], ["null", (r) => json(r, null)], ['"false"', (r) => json(r, "false")]]) {
    await forget(); await load(page);
    S.ownedAnswer = answer;
    const head = await buy(page);
    check(`ownership read: ${name}: nothing bought, says so`, S.sent.length === 0 && head.includes("Couldn't check whether you already own this. Nothing was bought."), `${S.sent.length} sent; ${head}`);
  }

  // ── 2. a payment without a clear answer ──
  for (const [name, how] of [["lost connection", lost], ["HTTP 500", broken]]) {
    if (!part(how === lost ? "lost" : "broken")) continue;
    await forget(); await load(page);
    const second = await tab(); await load(second); // opened before the payment: still lists both
    S.lose.set(SHIRT, how);
    const head = await buy(page);
    check(`${name}: sent once, says it may have gone through`, S.sent.join() === SHIRT && /may or may not have gone through/.test(head), `${S.sent} ${head}`);
    let o = await offered(page);
    check(`${name}: the open window no longer offers it`, o === "Asset:1003" && /unclear/i.test(await said(page, 1002)), o);
    if (process.env.SHOTS && how === lost) await page.locator(".rx-co-box").screenshot({ path: path.join(process.env.SHOTS, "doublebuy-unclear.png") });
    await reopen(page); o = await offered(page);
    check(`${name}: nor after closing and reopening the window`, o === "Asset:1003", o);
    await load(page); o = await offered(page);
    check(`${name}: nor after reloading the page`, o === "Asset:1003", o);
    S.lose.clear();
    const head2 = await buy(second);
    check(`${name}: a second tab that still lists it does not send it`, S.sent.filter((x) => x === SHIRT).length === 1 && /no clear answer/.test(head2), `${S.sent} ${head2}`);
    o = await offered(second);
    check(`${name}: and stops offering it`, o === "Asset:1003", o);
    await second.close();

    S.uid = 11;
    const other = await tab(); await load(other); o = await offered(other);
    check(`${name}: another account is not blocked`, o === "Asset:1002,Asset:1003", o);
    await other.close(); S.uid = 10;

    // later, the ownership read decides
    await later(); S.ownedAnswer = broken;
    await load(page); o = await offered(page);
    check(`${name}: later, ownership unreadable: still not offered`, o === "Asset:1003", o);
    S.ownedAnswer = null; S.owned.add(1002);
    await reopen(page);
    check(`${name}: later, owned: marked as owned`, /You own it/.test(await said(page, 1002)), await said(page, 1002));
    S.owned.delete(1002);
    await load(page); o = await offered(page);
    check(`${name}: later, clearly not owned: offered again`, o === "Asset:1002,Asset:1003", o);
    S.sent = []; await buy(page);
    check(`${name}: and then bought once`, S.sent.join() === [SHIRT, PANTS].join(), S.sent.join());
  }
  if (part("read")) { // a finished purchase, while Roblox's ownership answer is still behind
    await forget(); await load(page);
    const second = await tab(); await load(second);
    await buy(page); const sent = S.sent.length; S.owned.clear();
    await buy(second);
    check("bought in one tab: a second tab that still lists it sends nothing, and says why", sent === 2 && S.sent.length === 2 && /You bought this a moment ago/.test(await second.textContent("[data-rx=co-progress]")), `${sent} then ${S.sent.length}`);
    await second.close(); await load(page);
    check("bought: after a reload the window counts it as owned", await offered(page) === "nothing" && /You own it/.test(await said(page, 1002)), await said(page, 1002));
  }
  if (part("read")) { // a refusal is a clear answer: no block
    await forget(); await load(page);
    S.lose.set(SHIRT, (r) => json(r, { purchased: false, purchaseResult: "Price mismatch", errorMessage: "PriceMismatch" }));
    await buy(page); await reopen(page);
    const o = await offered(page);
    check("a refused purchase stays on offer", o === "Asset:1002,Asset:1003", o);
  }

  // ── 3. Quick buy on Marketplace cards ──
  if (part("quick")) {
  const shop = async () => { await page.goto("https://www.roblox.com/catalog", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(800); };
  const quick = async (confirm) => { // -> the toast, or "confirm" when it got as far as asking
    await page.evaluate(() => document.querySelectorAll(".rx-qb-toast").forEach((t) => t.remove()));
    await page.mouse.move(900, 800); await page.hover('.catalog-item-container:has(a[href*="/1002/"]) .item-card-thumb-container');
    await page.click('.rx-qb-buy[data-rx-key="Asset:1002"]:enabled', { timeout: 8000 });
    await page.waitForSelector("#rx-confirm, .rx-qb-toast", { timeout: 8000 });
    if (await page.$("#rx-confirm")) {
      if (!confirm) { await page.click("#rx-confirm .rx-cf-no"); await page.waitForSelector("#rx-confirm", { state: "detached" }); return "confirm"; }
      await page.click("#rx-confirm .rx-cf-yes"); await page.waitForSelector(".rx-qb-toast", { timeout: 8000 });
    }
    return page.textContent(".rx-qb-toast");
  };
  for (const [name, answer] of [["HTTP 500", broken], ["{}", (r) => json(r, {})]]) {
    await forget(); await shop(); S.ownedAnswer = answer;
    const t = await quick(false);
    check(`Quick buy, ownership read ${name}: does not ask, says so`, t.includes("Couldn't check whether you already own this. Nothing was bought."), t);
  }
  await forget(); await shop(); S.lose.set(SHIRT, lost);
  let t = await quick(true);
  check("Quick buy, lost payment: sent once, says it may have gone through", S.sent.length === 1 && /may or may not have gone through/.test(t), t);
  t = await quick(false);
  check("Quick buy: a second press does not offer it", /no clear answer/.test(t), t);
  await shop(); t = await quick(false);
  check("Quick buy: nor after a reload", /no clear answer/.test(t), t);
  await load(page); const o = await offered(page);
  check("Copy outfit knows about the Quick buy payment", o === "Asset:1003", o);

  // confirm left open, while another tab's payment for it is lost
  await forget(); await shop();
  await page.hover('.catalog-item-container:has(a[href*="/1002/"]) .item-card-thumb-container');
  await page.click('.rx-qb-buy[data-rx-key="Asset:1002"]:enabled'); await page.waitForSelector("#rx-confirm");
  const tab2 = await tab(); await load(tab2); S.lose.set(SHIRT, lost); await buy(tab2); await tab2.close(); S.lose.clear();
  await page.bringToFront(); await page.click("#rx-confirm .rx-cf-yes"); await page.waitForSelector(".rx-qb-toast");
  check("Quick buy: a confirm opened before another tab's lost payment sends nothing", S.sent.length === 1 && /no clear answer/.test(await page.textContent(".rx-qb-toast")), `${S.sent.length} sent`);
  }
  check("no other purchase request", S.leaks.length === 0, S.leaks.join());
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
