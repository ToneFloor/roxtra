// The 3D view on the item's picture: its switches, its failures and its end. The model itself is checked in test/e2e-view3d.mjs. See world.mjs.
// Breaks if: the picture goes before 3D is there, Roblox's own viewer opens under ours while ours loads, a failure by itself shows an error or is not tried once more, closing leaves a request running, a script's click opens it, or Test on avatar opens the tester without this item.
import { itemPage, routes, run, until } from "./world.mjs";

const look = { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, assets: [],
  bodyColor3s: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((k) => [`${k}Color3`, "FFCC99"])) };
const world = (render) => { const sent = []; return { sent, routes: routes(undefined, {
  "https://avatar.roblox.com/v2/avatar/users/10/avatar": look, "https://avatar.roblox.com/v1/avatar/render": async () => { sent.push(Date.now()); return render(); },
  "https://thumbnails.roblox.com/v1/assets-thumbnail-3d*": { state: "Pending" } }) }; };
const state = (page) => page.evaluate(() => { const r = document.querySelector("#rx-item-3d")?.shadowRoot, v = r?.querySelector(".view"); return { open: !!v && !v.hidden && !v.classList.contains("behind"), pill: !!r?.querySelector(".open3d") && !r.querySelector(".open3d").hidden, text: v?.textContent ?? "" }; });
const slow = async () => ({ status: 429, json: { errors: [] }, headers: { "retry-after": "2", "access-control-expose-headers": "retry-after" } }), no = async () => ({ status: 500, json: {} });

await run("view", { "item3d.enabled": true, "item3d.on": "click" }, async (b, check) => {
  let w = world(slow), page = await b.page("/catalog/5/Blue-hat", itemPage(), w.routes);
  const pill = (p) => p.locator("#rx-item-3d").getByRole("button", { name: "3D", exact: true });
  await pill(page).waitFor(); await page.waitForTimeout(500);
  check("on a click only: nothing is asked before it", w.sent.length === 0 && !(await state(page)).open);
  await pill(page).click(); await until(page, "it opens and asks", async () => (await state(page)).open && w.sent.length > 0);
  check("the view lies exactly on the picture", await page.evaluate(() => { const a = document.querySelector("#rx-item-3d").getBoundingClientRect(), p = document.querySelector(".item-details-thumbnail-container").getBoundingClientRect(); return Math.abs(a.width - p.width) < 1 && Math.abs(a.top - p.top) < 1; }));
  const tester = page.locator("#rx-item-3d").getByRole("button", { name: "Test on avatar" });
  await tester.waitFor(); await b.set({ "avatar.ugcTester": false }); await tester.waitFor({ state: "hidden" }); check("no try-on button while the UGC Tester is off", true);
  await b.set({ "avatar.ugcTester": true }); await tester.waitFor(); await tester.evaluate((e) => e.click()); await page.waitForTimeout(500);
  check("a script's click opens no tester", await page.locator("dialog").count() === 0);
  await tester.click(); await page.locator("dialog li[data-id='5']").waitFor(); check("Test on avatar: the tester opens with this item", true);
  await page.keyboard.press("Escape"); await page.locator("dialog").waitFor({ state: "detached" });
  await page.locator("#rx-item-3d").getByRole("button", { name: "2D" }).click();
  await until(page, "it closes", async () => !(await state(page)).open && (await state(page)).pill);
  const before = w.sent.length; await page.waitForTimeout(4000);
  check("closed during Roblox's wait: nothing more is sent", w.sent.length === before, w.sent.length); // 0.8.0 sent one more
  await page.close();

  w = world(no); page = await b.page("/catalog/5/Blue-hat", itemPage(), w.routes); await pill(page).click();
  await page.locator("#rx-item-3d").getByRole("button", { name: "Try again" }).waitFor(); check("a failure after a press says so", true);
  await page.close();

  w = world(no); page = await b.page("/catalog/5/Blue-hat", itemPage({ three: true }), w.routes);
  await until(page, "ours steps aside", async () => !(await state(page)).pill); check("with Roblox's own 3D button, ours is hidden", true);
  await page.evaluate(() => document.querySelector("button.enable-three-dee").click()); await page.waitForTimeout(400);
  check("a script's click does not open it", !(await state(page)).open);
  await page.locator("button.enable-three-dee").click(); await until(page, "it opens", async () => (await state(page)).open); check("a real press on Roblox's button opens it", true);
  await b.set({ "item3d.enabled": false }); await until(page, "it goes", async () => await page.locator("#rx-item-3d").count() === 0); check("off, live", true);
  await page.close();

  await b.set({ "item3d.enabled": true, "item3d.on": "me" });
  w = world(no); page = await b.page("/catalog/5/Blue-hat", itemPage(), w.routes);
  await until(page, "it tries by itself", () => w.sent.length > 0); await until(page, "the picture stays", async () => (await state(page)).pill && !(await state(page)).open); check("by itself: on a failure the picture just stays", true);
  await page.close();
  let answer; w = world(() => new Promise((done) => { answer = () => done({ status: 500, json: {} }); })); page = await b.page("/catalog/5/Blue-hat", itemPage({ three: true }), w.routes);
  await page.evaluate(() => { window.theirs = 0; document.querySelector("button.enable-three-dee").addEventListener("click", () => { window.theirs++; }); });
  await until(page, "it loads by itself", () => w.sent.length > 0); check("behind the picture", !(await state(page)).open);
  await page.locator("button.enable-three-dee").click(); await until(page, "ours is shown", async () => (await state(page)).open); check("Roblox's 3D pressed while ours loads: ours comes, not a second viewer", await page.evaluate(() => window.theirs) === 0);
  answer(); await page.locator("#rx-item-3d").getByRole("button", { name: "Try again" }).waitFor(); check("from the press on a failure says so", true);
  await page.close();
  w = world(slow); page = await b.page("/catalog/5/Blue-hat", itemPage(), w.routes);
  await until(page, "a second try", () => w.sent.length === 2); await page.waitForTimeout(4000);
  check("by itself: once more after the time Roblox names, and no third time", w.sent.length === 2 && w.sent[1] - w.sent[0] >= 1900 && (await state(page)).pill, w.sent);
  await page.close();
  w = world(slow); page = await b.page("/catalog/5/Blue-hat", itemPage(), w.routes);
  await until(page, "the first try is over", async () => w.sent.length > 0 && (await state(page)).pill); await pill(page).click(); await page.locator("#rx-item-3d").getByRole("button", { name: "2D" }).click();
  await page.waitForTimeout(4000); check("after a press nothing opens by itself any more", w.sent.length === 1 && !(await state(page)).open, w.sent);
  await page.close();
  w = world(no); page = await b.page("/catalog/5/Blue-hat", itemPage({ me: null }), w.routes); await pill(page).waitFor(); await page.waitForTimeout(800);
  check("signed out: it does not open by itself", w.sent.length === 0 && !(await state(page)).open);
});
