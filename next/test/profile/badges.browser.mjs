// Removing badges on your own Badges page, with the inventory button beside it.
//   node next/build.mjs --test && RX_OUT=dist-next-test node next/test/profile/badges.browser.mjs
// Breaks if: the button shows elsewhere or while off, the question leaves a name out, "no" or a script's click removes something, or a badge nobody chose goes.
import { ME, press, run, until } from "./mocks.mjs";
import { shot } from "./shots.mjs";

const html = (light) => `<!doctype html><html><head><title>Inventory</title><meta name="user-data" data-userid="${ME}" data-name="me"></head><body class="rbx-body ${light ? "light" : "dark"}-theme" style="margin:0;font:14px/20px Arial;${light ? "background:#fff;color:#202227" : "background:#121215;color:#d5d7dd"}"><div id="content" style="width:970px;margin:auto;padding:24px"><h1>My Inventory</h1><div id="assetsItems">Roblox's own list</div></div></body></html>`;
const NAMES = ["Welcome <b>1</b>", "Reached the top of the very long tower without falling once", "Beta tester"];
await run("badges", {}, async (b, check, part) => {
  let gone = []; const routes = { "https://users.roblox.com/v1/users/authenticated": { id: ME, name: "me" }, "https://thumbnails.roblox.com/*": { data: [] },
    [`https://badges.roblox.com/v1/users/${ME}/badges*`]: () => ({ json: { data: NAMES.map((name, i) => ({ id: 901 + i, name, awardingUniverse: { name: "Tower Climb" } })).filter((x) => !gone.includes(x.id)), nextPageCursor: null } }),
    "https://badges.roblox.com/v1/user/badges/*": (q) => { gone.push(Number(q.url().split("/").at(-1))); return { json: {} }; } };
  const button = (page) => page.getByRole("button", { name: "Remove badges" });
  await part("off", async () => { const page = await b.page(`/users/${ME}/inventory/#!/badges`, html(), routes); await page.waitForTimeout(1800); check("off: no button", await button(page).count() === 0); });
  await b.set({ "inventory.bulkBadges": true });
  await part("only on your own Badges page", async () => {
    let page = await b.page(`/users/42/inventory/#!/badges`, html(), routes); await page.waitForTimeout(1500); check("not on somebody else's", await button(page).count() === 0 || !await button(page).isVisible()); await page.close();
    page = await b.page(`/users/${ME}/inventory/#!/accessories`, html(), routes); await page.waitForTimeout(1500); check("not on another tab", !await button(page).isVisible().catch(() => false));
    await page.evaluate(() => { location.hash = "#!/badges"; }); await button(page).waitFor(); check("there after switching to Badges, beside the inventory button", await page.getByRole("button", { name: "Browse inventory" }).isVisible());
  });
  for (const light of [false, true]) await part(light ? "light" : "dark", async () => {
    gone = []; const mode = light ? "light" : "dark", page = await b.page(`/users/${ME}/inventory/#!/badges`, html(light), routes), dialog = page.getByRole("dialog"); await button(page).waitFor(); await page.waitForTimeout(400); await shot(page, `badges-page-${mode}`);
    await press(button(page)); await until(page, "three badges", async () => await dialog.locator(".b-row").count() === 3);
    check("names as text", (await dialog.locator(".b-row b").first().innerText()) === NAMES[0]);
    const pick = (i) => dialog.locator(".b-row").nth(i).getByRole("checkbox"); await press(pick(0)); await press(pick(1)); await page.waitForTimeout(300); await shot(page, `badges-${mode}`);
    const go = page.getByRole("button", { name: "Remove 2 badges" }), ask = page.locator("dialog,[role=alertdialog]").filter({ hasText: "for good?" }).last(); await press(go); await ask.waitFor();
    const words = await ask.innerText(); check("the question names both and not the third", words.includes(NAMES[0]) && words.includes(NAMES[1]) && !words.includes(NAMES[2]), words);
    await page.waitForTimeout(700); await shot(page, `badges-confirm-${mode}`); await press(ask.getByRole("button", { name: "Cancel" })); await page.waitForTimeout(300); check("Cancel removes nothing", gone.length === 0, gone);
    await press(go); await ask.waitFor(); const yes = ask.getByRole("button", { name: "Remove 2" }); await until(page, "awake", () => yes.isEnabled()); await yes.evaluate((e) => e.click()); await page.waitForTimeout(400); check("a script's click removes nothing", gone.length === 0, gone);
    await press(yes); await until(page, "both done", async () => /Removed 2 of 2/.test(await dialog.first().innerText()));
    check("exactly the two that were chosen", gone.join() === "901,902", gone); await until(page, "one row left", async () => await dialog.locator(".b-row").count() === 1);
    await page.waitForTimeout(400); await shot(page, `badges-after-${mode}`);
  });
});
