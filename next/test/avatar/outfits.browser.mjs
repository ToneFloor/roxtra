// "View outfits" on a profile: the button, Roblox's menu, one outfit, and that nothing is asked before.
//   node next/build.mjs --test && RX_OUT=dist-next-test node next/test/avatar/outfits.browser.mjs
// Breaks if: outfits load with the page, the menu line is missing or there twice, or a list that can't be read shows as "no outfits".
import { press, profilePage, profileRoutes, run, THEM } from "../profile/mocks.mjs";

// Each part has a page of its own, so one stop hides nothing. press(): our button fades in, and the kit ignores a press before it is half visible.
await run("view outfits", {}, async (b, check, part) => {
  const show = async (log = [], over = {}) => {
    const page = await b.page(`/users/${THEM}/profile`, profilePage(), profileRoutes(log, over)), open = page.locator("[data-rx=view-outfits]");
    await open.waitFor();
    return { page, open, win: page.locator("[data-rx=outfits-dialog]") };
  };
  await part("the button", async () => {
    const log = [], { page, open, win } = await show(log);
    check("nothing about outfits is asked before the press", !log.includes("outfits"));
    await press(open); await win.waitFor();
    await press(win.getByText("Beach Fit")); await win.getByText("Plaid Shirt").first().waitFor();
    check("an outfit opens with its items", await win.getByRole("button", { name: "All outfits" }).isVisible());
    await page.keyboard.press("Escape"); await win.waitFor({ state: "detached" });
  });
  await part("Roblox's menu", async () => {
    const { page, win } = await show(), line = page.locator("[data-rx=vo-item]");
    await page.locator("#user-profile-header-contextual-menu-button").click(); await line.first().waitFor();
    check("one line in Roblox's menu", await line.count() === 1);
    await press(line.first()); await win.waitFor();
    check("it opens the same window and closes the menu", await page.locator("#menu").count() === 0);
  });
  await part("a list that can't be read", async () => {
    const { open, win } = await show([], { [`https://avatar.roblox.com/v2/avatar/users/${THEM}/outfits*`]: { whatever: 1 } });
    await press(open); await win.waitFor(); // a stop here: the press did nothing. A stop on the next line: the window says something else
    await win.getByText("Outfits could not be loaded.").waitFor();
    check("a list that can't be read is an error", await win.getByText("No public outfits").count() === 0);
  });
});
