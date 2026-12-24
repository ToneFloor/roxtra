// The right-click menu's Copy ID, clean link and universe ID.   node build.mjs --test && RX_OUT=dist-test node test/profile/copyid.browser.mjs
// Breaks if: the wrong id is copied, a link keeps its tracking, a failed lookup copies something, or the code is on the page before the menu is used.
import { profilePage, profileRoutes, run, THEM, until } from "./mocks.mjs";

await run("copy id", {}, async (b, check) => {
  await b.ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  let answer = { json: { universeId: 9001 } };
  const page = await b.page(`/users/${THEM}/profile`, profilePage(), profileRoutes([], { "https://apis.roblox.com/universes/v1/places/*/universe": () => answer }));
  await page.bringToFront();
  /** What Chrome tells the worker when somebody picks a line of the menu. */
  const pick = (menuItemId, linkUrl) => b.worker.evaluate(async ([id, link, at]) => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    chrome.contextMenus.onClicked.dispatch({ menuItemId: id, linkUrl: link, pageUrl: at, editable: false }, tab);
  }, [menuItemId, linkUrl, page.url()]);
  const clip = () => page.evaluate(() => navigator.clipboard.readText()), says = (t) => page.getByText(t).first().waitFor();
  const copied = async (want) => { await until(page, `${want} is copied`, async () => await clip() === want); await says("Copied"); }; // the message before it may still stand there

  await pick("rx-copy-id", "https://www.roblox.com/catalog/5551/Blue-hat?refer=x"); await copied("5551");
  await pick("rx-copy-page-id"); await copied(String(THEM));
  await pick("rx-copy-link", "https://www.roblox.com/catalog/5551/Blue-hat?refer=x&ctx=y"); await until(page, "a link is copied", async () => (await clip()).startsWith("https"));
  check("a clean link", /^https:\/\/www\.roblox\.com\/catalog\/5551(\/|$)/.test(await clip()) && !/refer|ctx/.test(await clip()), await clip());
  await pick("rx-copy-universe", "https://www.roblox.com/games/1818/x"); await copied("9001");
  answer = { status: 500 };
  await pick("rx-copy-universe", "https://www.roblox.com/games/1819/y"); await says("Couldn't find the universe ID");
  check("a failed lookup copies nothing", await clip() === "9001");
  await page.close();
});
