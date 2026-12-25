// The 3D view after something was lost on the way. Breaks if: a picture that the graphics card gives back soon ends 3D, one that it keeps leaves an empty box or an open
// tool whose handles stand still, a screenshot of a lost picture is saved empty, or an item whose file got no answer stays away until a reload, or an avatar
// kept on this device in that time stays without a picture.
//   node build.mjs --test && RX_OUT=dist-test node test/avatar-editor/lost3d.browser.mjs
import { checks, openEditorPage, ready, until } from "./mocks.mjs";

const b = await openEditorPage(); let silent = false;
await b.ctx.route(/^https:\/\/assetdelivery\.roblox\.com\/v2\/asset\?id=201$/, (r) => silent ? r.abort() : r.fallback());
try { await checks("lost 3D", b, async (check) => {
  const page = await b.open(), f = await ready(page), box = f.locator(".canvas"), canvas = box.locator("canvas"), status = f.locator(".status"), again = status.getByRole("button", { name: "Try again" });
  await until("3D", () => f.evaluate(() => performance.getEntriesByName("rx-avatar-shown").length > 0), 45_000);
  await f.evaluate(() => { const real = Worker.prototype.postMessage; globalThis.makes = 0; Worker.prototype.postMessage = function (m, ...a) { if (m?.do === "make") globalThis.makes++; return real.call(this, m, ...a); }; });
  const makes = () => f.evaluate(() => globalThis.makes), lose = () => canvas.evaluate((c) => { window.lost = c.getContext("webgl2").getExtension("WEBGL_lose_context"); window.lost.loseContext(); });

  await canvas.hover(); await page.mouse.down(); await page.mouse.move(400, 300, { steps: 3 }); await page.mouse.up(); await until("the first drag takes the hint away", async () => await status.textContent() === "");
  // ── the picture comes back within 5 seconds, as after a driver reset ──
  await f.getByRole("button", { name: "Pictures" }).click(); await f.getByRole("menuitem", { name: "Screenshot" }).click(); const save = f.getByRole("button", { name: "Save the picture" }); await save.waitFor(); await page.waitForTimeout(400); // while a panel slides in, the browser gives a click to the page around the frame now and then
  await lose(); await save.click(); await f.getByText(/picture couldn't be made/).waitFor(); check("a screenshot of a lost picture is refused, not saved empty", true);
  const n = await makes(); await f.evaluate(() => window.lost.restoreContext()); await until("the figure is built anew", async () => await makes() > n); await page.waitForTimeout(6000);
  check("a picture that comes back soon: no message, the same view", await status.textContent() === "" && await canvas.count() === 1, await status.textContent());

  // ── it doesn't come back, with a tool open ──
  await f.getByRole("button", { name: "Move, turn, resize" }).click(); const handles = f.locator(".handles g"), grip = handles.locator("path").first(), on = () => handles.evaluate((g) => g.style.visibility !== "hidden" && !!g.querySelector("path")?.getAttribute("d")); await until("handles", on);
  await lose(); await status.getByText(/The 3D view stopped/).waitFor(); check("lost for good: it says so, Roblox's picture is there instead, and no handles", await f.locator(".still").evaluate((e) => e.classList.contains("on") && !!e.src) && await canvas.count() === 0 && !await on());
  await again.click(); await until("3D is back, and the open tool has its handles again", on);
  // low on the left: the hat's own handle goes up through the top of the view, and a press on that moves the hat, not the camera
  const at = await box.boundingBox(), x = at.x + at.width * 0.2, y = at.y + at.height * 0.8, was = await grip.getAttribute("d"); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 90, y, { steps: 5 }); await page.mouse.up();
  await until("the handles follow the camera of the new view", async () => await grip.getAttribute("d") !== was, 5000);
  check("Try again: 3D is back, the open tool follows it, and no message stays", await status.textContent() === "" && await f.getByText("Everything is saved").isVisible(), await status.textContent());

  // ── a file that gets no answer ──
  silent = true; await f.getByRole("button", { name: "Back to your items" }).click(); await f.locator(".main").filter({ hasText: "Red Fedora" }).click(); await status.getByText(/couldn't load the file: Red Fedora/).waitFor({ timeout: 30_000 });
  silent = false; await again.click(); await until("a press right away brings the hat", async () => await status.textContent() === "", 10_000); check("an item whose file got no answer comes with Try again", true);

  // ── an avatar kept on this device in that time ──
  await lose(); await status.getByText(/The 3D view stopped/).waitFor(); await f.getByRole("tab", { name: "Avatars" }).click(); await f.getByRole("button", { name: "On this device", exact: true }).click(); const keep = f.getByRole("button", { name: /Keep this avatar/ }); await keep.waitFor(); await page.waitForTimeout(400); await keep.click();
  const name = f.getByRole("dialog").getByRole("textbox"); await name.fill("Without 3D"); await page.waitForTimeout(400); await name.press("Enter"); const tile = f.locator(".it").filter({ hasText: "Without 3D" }), drawn = tile.locator("img.on"); await tile.waitFor(); await page.waitForTimeout(1000); const before = await drawn.count();
  await again.click(); await until("3D is back, and the kept avatar gets its picture", async () => await drawn.count() === 1, 45_000); check("kept without 3D: no picture at first, and one as soon as 3D is back", before === 0, before);
  check("no script errors", !b.errors.length, b.errors); await page.close();
}); } finally { await b.close(); }
