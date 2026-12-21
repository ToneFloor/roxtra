// "View outfits" on a profile: the button, Roblox's menu, one outfit, and that nothing is asked before.
//   node next/build.mjs --test && RX_OUT=dist-next-test node next/test/avatar/outfits.browser.mjs
// Breaks if: outfits load with the page, the menu line is missing or there twice, or a list that can't be read shows as "no outfits".
import { profilePage, profileRoutes, run, THEM } from "../profile/mocks.mjs";

await run("view outfits", {}, async (b, check) => {
  const log = [], page = await b.page(`/users/${THEM}/profile`, profilePage(), profileRoutes(log)), open = page.locator("[data-rx=view-outfits]");
  await open.waitFor();
  check("nothing about outfits is asked before the press", !log.includes("outfits"));
  await open.click(); const win = page.locator("[data-rx=outfits-dialog]");
  await win.getByText("Beach Fit").click(); await win.getByText("Plaid Shirt").first().waitFor();
  check("an outfit opens with its items", await win.getByRole("button", { name: "All outfits" }).isVisible());
  await page.keyboard.press("Escape"); await win.waitFor({ state: "detached" });
  await page.locator("#user-profile-header-contextual-menu-button").click(); const line = page.locator("[data-rx=vo-item]"); await line.waitFor();
  check("one line in Roblox's menu", await line.count() === 1);
  await line.click(); await win.waitFor(); check("it opens the same window and closes the menu", await page.locator("#menu").count() === 0);
  await page.close();
  const bad = await b.page(`/users/${THEM}/profile`, profilePage(), profileRoutes([], { [`https://avatar.roblox.com/v2/avatar/users/${THEM}/outfits*`]: { whatever: 1 } }));
  await bad.locator("[data-rx=view-outfits]").click(); await bad.getByText("Outfits could not be loaded.").waitFor();
  check("a list that can't be read is an error", await bad.getByText("No public outfits").count() === 0);
});
