// Equip multiple accessories: Roblox's own editor saves, and the hat you wore stays on.
//   node next/build.mjs --test && RX_OUT=dist-next-test node next/test/avatar/stack.browser.mjs
// Breaks if: the save goes out with one hat, a save is lost or sent twice, or the page hangs when our side is off.
import { avatarPage, ids, run, SHOP, until, world } from "./mocks.mjs";

// what Roblox's editor does: a new hat takes the place of the old one
const EDITOR = `const api = "https://avatar.roblox.com/";
window.ready = (async () => { await fetch(api + "v1/avatar-rules", { credentials: "include" }); window.now = await (await fetch(api + "v2/avatar/avatar", { credentials: "include" })).json(); })();
document.querySelectorAll("li.item-card").forEach((li) => li.addEventListener("click", async () => {
  const id = Number(li.querySelector("[data-thumbnail-target-id]").dataset.thumbnailTargetId); await window.ready;
  const assets = [...window.now.assets.filter((a) => a.assetType.id !== 8), { id, assetType: { id: 8, name: "Hat" } }].map((a) => ({ id: a.id, name: a.name, assetType: a.assetType }));
  await fetch(api + "v2/avatar/set-wearing-assets", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ assets }) }); window.saves = (window.saves || 0) + 1;
}));`;
await run("stacking", { "avatar.gridMulti": true }, async (b, check) => {
  const w = world(), page = await b.page("/my/avatar", avatarPage({ after: EDITOR }), w.routes());
  await page.evaluate(() => window.ready); await page.waitForTimeout(600);
  await page.locator('[data-thumbnail-target-id="15"]').click();
  await until(page, "saved", () => page.evaluate(() => window.saves === 1));
  check("the old hat stays on, in one save", w.sent.length === 1 && ids(w.worn.assets) === "13,15,50", w.sent);
  await b.set({ "avatar.gridMulti": false }); await page.waitForTimeout(400);
  await page.locator('[data-thumbnail-target-id="13"]').click();
  await until(page, "saved again", () => page.evaluate(() => window.saves === 2));
  check("switched off: Roblox's own save, unchanged", w.sent.length === 2 && w.sent[1][1].assets.length === 2, w.sent[1]);
  void SHOP;
});
