// What a player is worth: the card beside the name (profile.rolimons).
//   node build.mjs --test && RX_OUT=dist-test node test/profile/worth.browser.mjs      (SHOTS=folder: pictures)
// Breaks if: RAP is called value, private or unknown reads as 0, a card stands there without an answer, it covers or moves the name, Roblox's buttons or anything else, or your own amount shows in streamer mode.
import { ME, profilePage, profileRoutes, run, THEM, until } from "./mocks.mjs";
import { shot } from "./shots.mjs";

const INV = `https://inventory.roblox.com/v1/users/${THEM}/`, LONG = "A display name of twenty wide letters WWWWWWWWWWWWWWWWW";
const own = (...raps) => ({ data: raps.map((recentAveragePrice, i) => ({ userAssetId: i + 1, assetId: i + 1, name: `Item ${i}`, recentAveragePrice })), nextPageCursor: null });

await run("worth", { "profile.limiteds": false, "tags.profile": false }, async (b, check, part) => {
  let answer = {}, wait = null;
  await b.ctx.route("https://api.rolimons.com/players/**", async (r) => { await wait; return answer ? r.fulfill({ contentType: "application/json", body: JSON.stringify(answer) }) : r.fulfill({ status: 503, body: "" }); });
  // every place where something of Roblox's stands, in every frame from the first
  await b.ctx.addInitScript(() => { window.moves = []; let was = ""; const go = () => { const now = ["h1", ".stylistic-alts-username", ".buttons-show-on-desktop", "a.radius-circle"].map((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? `${Math.round(r.x)},${Math.round(r.y)}` : ""; }).join(" "); if (now !== was && document.querySelector("[data-rx-slot='profile/rolimons']")) { window.moves.push(now); was = now; } requestAnimationFrame(go); }; requestAnimationFrame(go); });
  const open = async (rolimons, { routes = {}, name, id = THEM, width = 1280 } = {}) => {
    await b.worker.evaluate(() => chrome.storage.local.remove(["rx.rol.players", "rx.rol.meta", "rx.rol.playerPause"])); answer = rolimons;
    const p = await b.page(`/users/${id}/profile`, profilePage({ name, me: ME }), profileRoutes([], routes)); await p.setViewportSize({ width, height: 900 }); return p;
  };
  const card = (p) => p.locator("a[data-rx=rolimons]"), words = async (p) => { await card(p).waitFor(); await p.waitForTimeout(300); return (await card(p).innerText()).replace(/\s*\n\s*/g, " | "); };
  /** Where the card stands: beside or under the name, and what it covers. */
  const place = (p) => p.evaluate(() => {
    const c = document.querySelector("a[data-rx=rolimons]").getBoundingClientRect(), of = (s) => [...document.querySelectorAll(s)].map((e) => [s, e.getBoundingClientRect()]).filter(([, r]) => r.width);
    const covers = [...of("h1"), ...of(".stylistic-alts-username"), ...of(".buttons-show-on-desktop"), ...of("a.radius-circle"), ...of(".avatar")].filter(([, r]) => c.left < r.right && c.right > r.left && c.top < r.bottom && c.bottom > r.top).map(([s]) => s);
    const n = document.querySelector("h1").getBoundingClientRect(); return { covers, where: c.left >= n.right ? "beside" : c.top >= n.bottom ? "under" : "?", in: c.right <= innerWidth };
  });
  const good = (s, where) => !s.covers.length && s.where === where && s.in;
  const still = (p) => p.evaluate(() => new Set(window.moves).size === 1);

  await part("value", async () => {
    let go; wait = new Promise((r) => { go = r; }); const p = await open({ success: true, value: 1_234_567, rap: 987_654 }); await p.locator("[data-rx=explore]").waitFor(); await p.waitForTimeout(600);
    check("no answer yet: nothing stands there", !await card(p).isVisible()); go(); wait = null;
    const t = await words(p); check("value big, RAP under it", t === "R$ 1,234,567 | Rolimons value · RAP R$ 987,654", t);
    check("the whole card is a link to Rolimons in a new tab", await card(p).evaluate((a) => [a.href, a.target, a.rel, a.querySelectorAll("svg").length].join()) === `https://www.rolimons.com/player/${THEM},_blank,noopener noreferrer,1`);
    const s = await place(p); check("beside the name, on nothing", good(s, "beside"), s); check("nothing of Roblox's moved", await still(p), await p.evaluate(() => window.moves)); await shot(p, "worth-value");
    for (const width of [1000, 780, 700, 390]) { await p.setViewportSize({ width, height: 900 }); await p.waitForTimeout(300); const w = await place(p); check(`${width} px: ${w.where} the name, on nothing`, good(w, width < 768 ? "under" : w.where), w); await shot(p, `worth-value-${width}`); }
    await p.close();
  });
  for (const width of [390, 800]) await part(`narrow from the start: ${width}`, async () => { const p = await open({ success: true, value: 1_234_567, rap: 987_654 }); await p.setViewportSize({ width, height: 900 }); await p.reload(); await words(p); const s = await place(p); check(`${width} px from the start: under the name, its room was there before it`, good(s, "under") && await still(p), [s, await p.evaluate(() => window.moves)]); await p.close(); });
  await part("long name", async () => { const p = await open({ success: true, value: 1_234_567, rap: 987_654 }, { name: LONG }); await words(p); const s = await place(p); check("a long name: under it, nothing covered or cut short", good(s, "under"), s); check("a long name: nothing moved either", await still(p), await p.evaluate(() => window.moves)); await shot(p, "worth-long"); await p.close(); });
  await part("RAP only", async () => {
    let p = await open({ success: false }, { routes: { [`${INV}assets/collectibles*`]: own(1000, 2500) } }), t = await words(p); check("Rolimons doesn't know them: Roblox's RAP, never called value", t === "R$ 3,500 | RAP of 2 Limiteds", t); await shot(p, "worth-rap"); await p.close();
    p = await open({ success: true, value: 0, rap: 700 }); t = await words(p); check("Rolimons knows only the RAP", t === "R$ 700 | RAP, no Rolimons value", t); await p.close();
    p = await open({ success: false }, { routes: { [`${INV}assets/collectibles*`]: own(null) } }); await p.waitForTimeout(1500); check("Limiteds without a price: no card, not R$ 0", !await card(p).isVisible()); await p.close();
  });
  await part("none", async () => { const p = await open({ success: false }, { routes: { [`${INV}assets/collectibles*`]: own() } }), t = await words(p); check("no Limiteds", t === "R$ 0 | No Limiteds", t); await shot(p, "worth-none"); await p.close(); });
  await part("private", async () => { const p = await open({ success: true, privacy_enabled: true, value: 5, rap: 5 }, { routes: { [`${INV}can-view-inventory`]: { canView: false } } }), t = await words(p); check("private", t === "Private | Their Limiteds are hidden", t); await shot(p, "worth-private"); await p.close(); });
  await part("no answer", async () => { const p = await open(null, { routes: { [`${INV}assets/collectibles*`]: () => ({ status: 500 }) } }); await p.waitForTimeout(3000); check("no answer at all: no card, and nothing moved", !await card(p).isVisible() && await still(p), await p.evaluate(() => window.moves)); await p.close(); });
  await part("your own", async () => {
    const p = await open({ success: true, value: 9000, rap: 8000 }, { id: ME, routes: { [`https://users.roblox.com/v1/users/${ME}`]: { id: ME, name: "me", description: "" }, [`https://avatar.roblox.com/v1/users/${ME}/avatar`]: { assets: [], bodyColors: {} } } });
    check("on your own profile too", (await words(p)).startsWith("R$ 9,000")); const blur = () => card(p).evaluate((e) => getComputedStyle(e).filter); check("readable", await blur() === "none");
    await b.set({ "streamer.preset": "streaming" }); await until(p, "streamer mode hides it", async () => await blur() !== "none"); check("streamer mode: your amount is hidden", true); await b.set({ "streamer.preset": "off" });
    await b.set({ "profile.rolimons": false }); await until(p, "switched off", async () => await card(p).count() === 0); check("off: gone", await p.locator("[data-rx-slot='profile/rolimons']").count() === 0); await p.close();
  });
});
