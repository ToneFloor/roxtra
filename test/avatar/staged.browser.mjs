// The staged editor (off by default) with the 3D model refused: everything but the handles.
//   node build.mjs --test && RX_OUT=dist-test node test/avatar/staged.browser.mjs
// Breaks if: a press on a card reaches Roblox or sends something, Save sends twice or undoes a change from elsewhere, a missing box leaves half an editor, two quick presses on a card put it on and off again, or the quick tools offer to save the look that is no longer shown.
import { avatarPage, ids, run, SHOP, until, world } from "./mocks.mjs";

await run("staged editor", { "avatar.aved": true }, async (b, check) => {
  const w = world(), busy = { "https://avatar.roblox.com/v1/avatar/render": () => ({ status: 500 }) }, page = await b.page("/my/avatar", avatarPage(), w.routes(busy)), left = page.locator("#rx-aved-left");
  const save = left.getByRole("button", { name: "Save", exact: true });
  await save.waitFor();
  check("Roblox's picture makes room, its tabs and grid stay", await page.evaluate(() => getComputedStyle(document.querySelector("#UserAvatar")).display === "none" && document.querySelectorAll("li.item-card").length === 3));
  const quick = page.locator("#rx-side"); await quick.getByRole("button", { name: "Update outfit" }).waitFor();
  check("the quick tools do not offer to save the old look as an outfit", await quick.getByRole("button", { name: "Save as outfit" }).count() === 0);
  check("nothing to save yet", await save.isDisabled());
  await page.locator('[data-thumbnail-target-id="15"]').click(); await until(page, "staged", () => save.isEnabled());
  check("a card press is staged: Roblox does not hear it, nothing is sent", await page.evaluate(() => !window.worn) && w.sent.length === 0);
  await quick.getByRole("button", { name: "Update outfit" }).click();
  check("updating an outfit waits until the shown look is saved", /save/i.test((await quick.getByRole("status").allInnerTexts()).join(" ")) && await quick.getByLabel("Outfit").count() === 0);
  await left.getByRole("button", { name: "Undo" }).click(); check("undo", await save.isDisabled());
  await left.getByRole("button", { name: "Redo" }).click(); check("redo", await save.isEnabled());
  await save.evaluate((e) => e.click()); await page.waitForTimeout(300);
  check("a script's click does not save", w.sent.length === 0);
  w.worn = { ...w.worn, assets: [...w.worn.assets, SHOP[2]] }; // hair put on in the app meanwhile
  await save.click(); await until(page, "saved", () => w.sent.length > 0); await page.waitForTimeout(500);
  check("one request, and the hair stays on", w.sent.length === 1 && ids(w.worn.assets) === "13,15,16,50", w.sent);
  await left.getByRole("button", { name: "Adjust Red Cap" }).click(); const right = page.locator("#rx-aved-right");
  await right.getByLabel("Left and right number").fill("9"); await save.click(); await until(page, "adjusted", () => w.sent.length === 2);
  check("a typed value is put inside Roblox's limit; right on the screen is a minus for Roblox", w.worn.assets.find((a) => a.id === 13).meta.position.X === -0.25, w.worn.assets);
  await page.close();

  const p2 = await b.page("/my/avatar", avatarPage().replace('class="redraw-avatar"', 'class="something-new"'), world().routes(busy));
  await p2.waitForTimeout(2500);
  check("a page it does not know is left alone", await p2.locator('#rx-aved-left, #rx-aved-view, [data-rx-aved-hide], [data-rx-slot$="staged"]').count() === 0);

  const late = Object.entries(world().routes(busy)).map(([at, a]) => [at, async (q) => { await new Promise((r) => setTimeout(r, 150)); return typeof a === "function" ? a(q) : { json: a }; }]);
  // Roblox draws this page after we are ready; a stand-in page is there at once. So only what moves after our empty room is there counts
  await b.ctx.addInitScript(() => new MutationObserver((_, o) => { if (document.querySelector('[data-rx-slot$="staged"]')) { window.roomAt = performance.now(); o.disconnect(); } }).observe(document, { childList: true, subtree: true }));
  const p3 = await b.page("/my/avatar", avatarPage(), Object.fromEntries(late)); await p3.locator("#rx-aved-right").getByRole("button", { name: "Red Cap" }).waitFor();
  const moves = await p3.evaluate(async () => {
    const all = []; new PerformanceObserver((l) => all.push(...l.getEntries())).observe({ type: "layout-shift", buffered: true }); await new Promise((r) => setTimeout(r, 300));
    return all.map((e) => ({ by: Number(e.value.toFixed(3)), at: Math.round(e.startTime - window.roomAt), what: e.sources.map((s) => s.node?.className || s.node?.id || s.node?.nodeName) }));
  });
  console.log("what moved while the editor came:", JSON.stringify(moves));
  check("Roblox's grid does not jump when the recent items come", moves.every((m) => Number.isFinite(m.at)) && !moves.some((m) => m.at > 140 && m.by > 0.02 && /tab-content|item-card/.test(String(m.what))), moves);
  const room = await p3.evaluate(() => { const box = document.querySelector('[data-rx-slot$="staged"]'); return { kept: parseFloat(box.style.minHeight), needed: document.querySelector("#rx-aved-right").getBoundingClientRect().height }; });
  check("the room kept for them is what they need", Math.abs(room.kept - room.needed) <= 1, room);
  await p3.locator('[data-thumbnail-target-id="15"]').dblclick(); await p3.waitForTimeout(1200);
  check("two presses while the item is looked up: it goes on once", await p3.locator("#rx-aved-left [data-rx=aved-count]").innerText() === "3 items");
});
