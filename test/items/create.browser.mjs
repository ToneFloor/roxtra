// create.roblox.com: animated images, the off-sale card, a place's versions, Favorite, and the Download button they share a spot with.
//   node build.mjs --test && RX_OUT=dist-test node test/items/create.browser.mjs
// Markup and test ids: the public store pages, read signed out on 2026-12-21 (STORE) and signed in on 2026-12-24 (NEW). The version table is a guess.
// Breaks if: Download lands loose beside the card, a favourite is sent without the question or shown as saved when it was not, a version is fetched
// before a press, or the wrong version is saved.
import { run, until } from "./world.mjs";

const SHOTS = process.env.SHOTS ?? "test/shots/avatar", /* not in git */ HOST = "https://create.roblox.com", ME = 10;
// Roblox's own colours there follow color-scheme through light-dark(), with the mode as a class on <html>
const V = { "content-default": ["#494d5a", "#d5d7dd"], "content-emphasis": ["#202227", "#f7f7f8"], "content-muted": ["#6a6f81", "#bcbec8"], "surface-0": ["#fff", "#121215"], "surface-100": ["#f7f7f8", "#191a1f"], "surface-200": ["#fff", "#202227"], "stroke-default": ["#1b254b1f", "#d0d9fb1f"], "state-hover": ["#1b254b14", "#d0d9fb14"], "action-sub-emphasis-background": ["#202227", "#f7f7f8"], "action-sub-emphasis-foreground": ["#f7f7f8", "#202227"] };
const doc = (body) => `<!doctype html><html class="color-mode-dark"><head><title>Creator Store</title><style>html.color-mode-dark{color-scheme:dark}html.color-mode-light{color-scheme:light}
body{${Object.entries(V).map(([k, [l, d]]) => `--color-${k}:light-dark(${l},${d})`).join(";")};margin:0;padding:24px 40px;background:var(--color-surface-0);color:var(--color-content-emphasis);font:16px Arial}
.head,.row{display:flex;gap:12px}.head{justify-content:space-between}[data-testid=assetButtonsTestId]{display:flex;flex-direction:column}.row{justify-content:space-between}
[data-testid=PLAYWRIGHT_thumbnailColumn]{width:360px;height:360px;background:var(--color-surface-200)}.pic{width:360px;height:360px}[data-testid=errorPage]{display:flex;justify-content:center;padding:60px 0}td{padding:12px;border-bottom:1px solid var(--color-stroke-default)}</style></head><body>${body}</body></html>`;
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=";
const STORE = doc(`<div class="head"><div><div class="title">Spinning star</div></div><div data-testid="assetButtonsTestId"><div class="row"><button>More</button><button>Save</button><button>Get Image</button></div></div></div><div data-testid="PLAYWRIGHT_thumbnailColumn"><span><img class="pic" src="${PIXEL}"></span></div>`);
const NEW = doc(`<div data-testid="PLAYWRIGHT_assetMediaContainer"><div data-testid="asset-details-media-thumbnail"><span><img class="pic" src="${PIXEL}"></span></div></div><div class="head" data-testid="asset-details-header-identity-row"><div class="title">Spinning star</div><div data-testid="asset-details-header-actions" style="display:flex;flex-direction:column;gap:4px;flex-shrink:0"><div class="row" data-testid="asset-details-header-buttons"><div data-testid="asset-details-header-primary-action"><button>Get Image</button></div><button aria-label="More options">...</button></div></div></div>`);
const NONE = doc(`<div data-testid="errorPage"><div><h4>We couldn't find the page you were looking for</h4><p>404 Page Not Found</p></div></div>`);
const VERSIONS = doc(`<h1>Version history</h1><table><tbody>${[12, 11].map((v, i) => `<tr data-testid="version-history-${i}"><td>${v}</td><td>Dec ${i + 1}, 2026</td><td><button>Restore</button></td></tr>`).join("")}</tbody></table>`);

const cors = { "access-control-allow-origin": HOST };
const say = (json, status = 200) => () => ({ json, status, headers: cors });
const shot = async (p, name) => { if (!SHOTS) return; for (const mode of ["dark", "light"]) { await p.evaluate((m) => { document.documentElement.className = `color-mode-${m}`; }, mode); await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/${name}-${mode}.png` }); } await p.evaluate(() => { document.documentElement.className = "color-mode-dark"; }); };
/** The file server. `/7`: a sheet of a red and a blue frame, drawn by the page itself. */
const files = async (p, bodies) => { const got = []; await p.route("https://c0.rbxcdn.com/**", (r) => { const name = r.request().url().split("/").pop(); got.push(name); return r.fulfill({ headers: cors, body: bodies[name] ?? "" }); }); return got; };
const ASK = { "https://users.roblox.com/v1/users/authenticated": say({ id: ME }), "https://thumbnails.roblox.com/v1/assets?*": say({ data: [] }),
  "https://assetdelivery.roblox.com/v2/assetId/*": (q) => ({ json: { locations: [{ location: `https://c0.rbxcdn.com/${/assetId\/(\d+(?:\/version\/\d+)?)/.exec(q.url())[1].replace("/version/", "v")}` }] }, headers: cors }) };
const asset = (over) => ({ "https://economy.roblox.com/v2/assets/*/details": say({ Name: "Spinning star", AssetTypeId: 95, Created: "2015-01-02T00:00:00Z", Updated: "2016-03-04T00:00:00Z", Creator: { Name: "Bob" }, ...over }) });

await run("create.roblox.com", { "item.storeFavorite": true }, async (b, check, part) => {
  // the worker sends the favourite itself, where the page's mocks don't reach
  await b.worker.evaluate(() => { globalThis.favs = []; globalThis.mode = "ok"; const real = fetch; globalThis.fetch = async (u, o = {}) => { const url = String(u); if (url.includes("/users/authenticated")) return new Response('{"id":10}'); if (!url.includes("/favorite")) return real(u, o); globalThis.favs.push(`${o.method} ${url}`); if (globalThis.mode === "lost") throw new TypeError("Failed to fetch"); return new Response("{}", { status: globalThis.mode === "no" ? 400 : 200 }); }; });
  const sent = () => b.worker.evaluate(() => globalThis.favs), mode = (m) => b.worker.evaluate((x) => { globalThis.mode = x; }, m);
  let mine = null;
  let total = 41; const favs = { "https://catalog.roblox.com/v1/favorites/users/10/assets/*/favorite": () => ({ json: mine, headers: cors }), "https://catalog.roblox.com/v1/favorites/assets/*/count": async () => say(total)() };

  const blank = await b.ctx.newPage(), sheet = Buffer.from((await blank.evaluate(() => { const c = document.createElement("canvas"); c.width = 128; c.height = 64; const g = c.getContext("2d"); g.fillStyle = "#e03030"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#3060e0"; g.fillRect(64, 0, 64, 64); return c.toDataURL(); })).split(",")[1], "base64"); await blank.close();
  const manifest = JSON.stringify({ clips: [{ frames: [{ index: 0, duration: 200 }, { index: 1, duration: 200 }] }], frames: [{ asset: "rbxassetid://7", rect: [0, 0, 64, 64] }, { asset: "rbxassetid://7", rect: [64, 0, 128, 64] }] });
  /** Download and Favorite stand in one row below Roblox's "Get". */
  const underGet = async (p) => { const at = (name) => p.getByRole("button", { name }).first(), down = at(/Download/), star = at(/^Favorite/); await down.waitFor(); await star.waitFor(); const [a, d, get] = await Promise.all([star, down, at("Get Image")].map((x) => x.boundingBox())); return [Math.abs(a.y + a.height / 2 - d.y - d.height / 2) <= 1 && a.x > d.x && d.y >= get.y + get.height, { a, d, get }]; };
  await part("animated image and favourite", async () => {
    const p = await b.page(`${HOST}/store/asset/555/star`, STORE, { ...ASK, ...asset(), ...favs }), got = await files(p, { 555: manifest, 7: sheet });
    await p.reload(); await p.locator("[data-rx=anim-preview]").waitFor();
    const colour = () => p.evaluate(() => [...document.querySelector("[data-rx=anim-preview]").getContext("2d").getImageData(5, 5, 1, 1).data].slice(0, 3).join());
    const seen = new Set(); await until(p, "both frames", async () => { seen.add(await colour()); return seen.has("224,48,48") && seen.has("48,96,224"); }); check("both frames are played", true);
    const size = await p.locator("[data-rx=anim-preview]").boundingBox(); check("it has the size of the picture it stands in for", size.width === 360 && size.height === 360 && !await p.locator("img.pic").isVisible(), size);
    check("the sheet is fetched once per visit", got.filter((x) => x === "7").length <= 2, got);

    const row = p.locator("#rx-create-download"), star = p.getByRole("button", { name: /^Favorite/ });
    check("one row under Get: Download, then Favorite", ...await underGet(p)); await shot(p, "store");
    await star.evaluate((e) => e.click()); await p.waitForTimeout(300); check("a script's click asks nothing", await p.getByRole("alertdialog").count() === 0);
    await star.click(); await p.getByRole("alertdialog").waitFor(); check("a press asks, and names the asset", /Spinning star \(asset 555\)/.test(await p.getByRole("alertdialog").innerText()) && (await sent()).length === 0); await shot(p, "favourite-ask");
    await p.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click(); await p.waitForTimeout(300); check("Cancel sends nothing", (await sent()).length === 0);
    const yes = async () => { await p.getByRole("button", { name: /^Favorite/ }).click(); await p.getByRole("alertdialog").getByRole("button", { name: /^(Add|Remove)$/ }).click(); await p.getByRole("alertdialog").waitFor({ state: "detached" }); /* it fades out */ };
    await mode("no"); await yes(); await p.getByText("Roblox didn't save that. Nothing changed.").waitFor(); check("refused: said so, still not a favourite", /^Favorite · 41/.test((await star.innerText()).trim()));
    await mode("lost"); await yes(); await p.getByText("still shows the old state").waitFor(); check("a lost answer: Roblox is asked what is true", (await sent()).length === 2 && /^Favorite · 41/.test((await star.innerText()).trim()));
    await mode("ok"); await yes(); await p.getByRole("button", { name: /^Favorited · 42/ }).waitFor(); check("added, once", (await sent()).filter((x) => x === "POST https://catalog.roblox.com/v1/favorites/users/10/assets/555/favorite").length === 3);
    total = 57; await b.set({ "item.storeFavorite": false }); await until(p, "Favorite goes", async () => await p.getByRole("button", { name: /^Favorite/ }).count() === 0); await b.set({ "item.storeFavorite": true }); await p.getByRole("button", { name: /^Favorite · 57/ }).waitFor(); check("the number is asked anew, never from memory", true);
    await b.set({ "item.assetTools": false }); await until(p, "Favorite stays without Download", async () => await row.count() === 0 && await p.getByRole("button", { name: /^Favorite/ }).isVisible()); check("Download off: Favorite keeps its place", true); await b.set({ "item.assetTools": true });
    await b.set({ "item.animPreview": false }); await until(p, "Roblox's picture is back", () => p.locator("img.pic").isVisible()); check("preview off, live", true); await b.set({ "item.animPreview": true }); await p.close();
  });

  await part("the new store page", async () => {
    const p = await b.page(`${HOST}/store/asset/555/star`, NEW, { ...ASK, ...asset(), ...favs }); await files(p, { 555: manifest, 7: sheet }); await p.reload();
    await p.locator("[data-rx=anim-preview]").waitFor(); check("the image plays in its picture's place", !await p.locator("img.pic").isVisible()); check("Download and Favorite are under Get too", ...await underGet(p)); await shot(p, "store-new"); await p.close();
  });

  await part("off sale", async () => {
    const p = await b.page(`${HOST}/store/asset/9/x`, NONE, { ...ASK, ...asset({ Name: "Old Model", AssetTypeId: 10, Description: "<b>gone</b> but here" }) }), box = p.locator("#rx-offsale"), down = p.locator("#rx-offsale > #rx-create-download");
    await box.getByText("Old Model").waitFor(); check("the card: name, maker, text as text", await box.getByText(/^By Bob · Created .*2015 · Updated .*2016$/).isVisible() && await box.getByText("<b>gone</b> but here").isVisible());
    await down.getByRole("button", { name: "Download" }).waitFor(); check("Download is inside the card, and only there", await p.locator("#rx-create-download").count() === 1); await shot(p, "offsale");
    await b.set({ "item.offSalePage": false }); await until(p, "the card goes, Download stays", async () => await box.count() === 0 && await p.locator('[data-testid="errorPage"] + #rx-create-download').getByRole("button", { name: "Download" }).isVisible()); check("card off: Download under Roblox's message", true);
    await b.set({ "item.offSalePage": true }); await down.getByRole("button", { name: "Download" }).waitFor(); check("card on again: Download moves back in", true);
    await b.set({ "item.assetTools": false }); await until(p, "Download goes", async () => await p.locator("#rx-create-download").count() === 0); check("Download off: the card stays", await box.isVisible()); await b.set({ "item.assetTools": true }); await p.close();
    const gone = await b.page(`${HOST}/store/asset/9/x`, NONE, { ...ASK, "https://economy.roblox.com/v2/assets/*/details": say({ errors: [] }, 400) }); await gone.waitForTimeout(1500); check("no such asset: Roblox's page is left alone", await gone.locator("#rx-offsale, #rx-create-download").count() === 0); await gone.close();
  });

  await part("place versions", async () => {
    let denied = false; const deliver = ASK["https://assetdelivery.roblox.com/v2/assetId/*"];
    const p = await b.page(`${HOST}/dashboard/creations/experiences/1/places/23/version-history`, VERSIONS, { ...ASK, "https://assetdelivery.roblox.com/v2/assetId/*": (q) => denied ? { status: 403, json: {}, headers: cors } : deliver(q), ...asset({ Name: "My place", AssetTypeId: 9 }) }), got = await files(p, { "23v11": "<roblox!\u0089place", "23v12": "<roblox!\u0089place" });
    const rows = p.locator("tr").getByRole("button", { name: "Download" }); await rows.nth(1).waitFor(); check("one button per version, nothing fetched yet", await rows.count() === 2 && got.length === 0); await shot(p, "versions");
    const [file] = await Promise.all([p.waitForEvent("download"), rows.nth(1).click()]); check("saves that version, for Studio", file.suggestedFilename() === "My place v11.rbxl" && got.join() === "23v11", [file.suggestedFilename(), got]);
    await p.evaluate(() => { document.querySelector("tr td").textContent = "7"; }); denied = true; await rows.nth(0).click(); await p.getByText("Roblox doesn't share this file with your account.").waitFor(); check("a place you can't edit: said so, nothing fetched", got.length === 1);
    await b.set({ "item.versions": false }); await until(p, "the buttons go", async () => await rows.count() === 0); check("its parent off, live", true); await p.close();
  });
});
