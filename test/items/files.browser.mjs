// The File row, the icons next to the cart, Explorer, Content, versions, and the Creator Store button. See world.mjs for how to run it.
// "More item attributes" reads the file by itself and is off here: extras.browser.mjs has both together.
// Breaks if: a file is fetched before a press or with cookies, twice for the same item, a broken file is shown as a network problem, the tree can't be
// used by keyboard, or someone who can't edit the item sees Versions.
import { head, itemPage, ME, routes, run, until } from "./world.mjs";

const XML = `<roblox version="4"><Item class="Accessory" referent="A"><Properties><string name="Name">Cap</string></Properties><Item class="Part" referent="B"><Properties><string name="Name">Handle</string></Properties>
  <Item class="SpecialMesh" referent="C"><Properties><string name="Name">Mesh</string><Content name="MeshId"><url>rbxassetid://101</url></Content><Content name="TextureId"><url>rbxassetid://102</url></Content></Properties></Item></Item></Item></roblox>`;
const place = { "https://assetdelivery.roblox.com/v2/assetId/*": async (q) => ({ json: { locations: [{ location: `https://c0.rbxcdn.com/${/assetId\/(\d+)/.exec(q.url())[1]}` }] } }),
  "https://develop.roblox.com/v1/assets/5/saved-versions*": { data: [{ assetVersionNumber: 2, created: "2026-12-10" }, { assetVersionNumber: 1, created: "2026-12-01" }], nextPageCursor: null } };
/** The file server. `body`: what the item's own file holds. */
const cdn = async (page, body, origin = "https://www.roblox.com") => { const got = []; await page.route("https://c0.rbxcdn.com/**", (r) => { got.push({ url: r.request().url(), cookie: r.request().headers().cookie }); return r.fulfill({ headers: { "access-control-allow-origin": origin }, body: r.request().url().endsWith("/5") ? body : "\u0089PNG" }); }); return got; };

await run("files", { "item.attributes": false }, async (b, check) => {
  const page = await b.page("/catalog/5/Blue-hat", itemPage(), routes(undefined, place)), got = await cdn(page, XML), row = page.locator("#rx-item > [slot=file]");
  await row.getByRole("button", { name: "Explorer" }).waitFor(); await row.getByRole("button", { name: "Versions" }).waitFor();
  check("the buttons of a hat", (await row.getByRole("button").allInnerTexts()).map((t) => t.trim()).join() === "Download,Texture,Mesh,Content,Explorer,Versions", await row.getByRole("button").allInnerTexts());
  check("nothing is fetched before a press", got.length === 0);
  const [file] = await Promise.all([page.waitForEvent("download"), row.getByRole("button", { name: "Download" }).click()]);
  check("saved under its name, as what it is", file.suggestedFilename() === "Blue hat.rbxmx", file.suggestedFilename());
  await row.getByText("Saved as .rbxmx").waitFor();

  await page.locator("#rx-item-tools").getByRole("button", { name: /^Explorer/ }).click();
  const box = page.getByRole("dialog"), tree = box.getByRole("tree");
  await tree.getByRole("treeitem").first().waitFor();
  check("one download for both", got.length === 1 && !got[0].cookie, got);
  await tree.focus(); await page.keyboard.press("Home"); await page.keyboard.press("End");
  await box.getByRole("link", { name: "Asset 101" }).waitFor().catch(() => {});
  const names = async () => (await tree.getByRole("treeitem").allInnerTexts()).map((t) => t.split("\n")[0].trim());
  check("two levels open to begin with", (await names()).join() === "Cap,Handle,Mesh", await names());
  check("the last one is a mesh, and links to its assets", await box.getByRole("link", { name: "Asset 101" }).isVisible() && await box.getByRole("link", { name: "Asset 102" }).isVisible());
  await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowLeft"); await until(page, "Handle closes", async () => (await names()).length === 2); check("left arrow: to the parent, then closes it", true);
  await page.keyboard.press("ArrowRight"); await until(page, "Handle opens", async () => (await names()).length === 3); check("right arrow opens it", true);
  await box.getByRole("tab", { name: "Content" }).click(); await box.getByText("TextureId").waitFor(); check("Content lists what it uses", await box.getByText("MeshId").isVisible());
  await page.keyboard.press("Escape"); await until(page, "the window closes", async () => await page.getByRole("dialog").count() === 0);
  await row.getByRole("button", { name: "Versions" }).click(); await row.getByText("v2").waitFor(); check("versions of your own item", await row.getByRole("button", { name: "Download version 1" }).isVisible());
  await b.set({ "item.versions": false }); await until(page, "Versions goes", async () => await row.getByRole("button", { name: "Versions" }).count() === 0); check("versions off, live", true);
  await b.set({ "item.versions": true }); await page.close();

  const theirs = { "https://economy.roblox.com/v2/assets/*/details": { Name: "Blue hat", AssetTypeId: 8, Creator: { CreatorType: "User", CreatorTargetId: ME + 1 } } };
  const p2 = await b.page("/catalog/5/Blue-hat", itemPage(), routes(undefined, { ...theirs, ...place })); await cdn(p2, "<a ".repeat(100_000));
  const r2 = p2.locator("#rx-item > [slot=file]"); await r2.getByRole("button", { name: "Explorer" }).click();
  await p2.getByRole("dialog").getByText("ROXTRA couldn't read this file.").waitFor(); check("a hostile file: said so, and the page goes on", true);
  check("someone else's item: no Versions", await r2.getByRole("button", { name: "Versions" }).count() === 0);
  await p2.close();
  const p4 = await b.page("/catalog/5/Blue-hat", itemPage(), routes(undefined, { ...theirs, "https://assetdelivery.roblox.com/v2/assetId/*": async () => ({ status: 403, json: { errors: [] } }) }));
  await p4.locator("#rx-item-tools").getByRole("button").first().click(); await p4.getByRole("alert").filter({ hasText: "Roblox doesn't share this file with your account." }).waitFor(); check("the icon beside the cart: a failure is said there too, not only in the card", true);
  await p4.close();

  const cors = (json) => async () => ({ json, headers: { "access-control-allow-origin": "https://create.roblox.com" } });
  const p3 = await b.page("https://create.roblox.com/store/asset/5/Blue-hat", `${head(null)}<body><main><div>Blue hat</div><div data-testid="assetButtonsTestId"><div id="get"><button>Get Model</button></div></div></main></body></html>`, {
    "https://economy.roblox.com/v2/assets/5/details": cors({ Name: "Blue hat", AssetTypeId: 10 }), "https://assetdelivery.roblox.com/v2/assetId/5": cors({ locations: [{ location: "https://c0.rbxcdn.com/5" }] }) });
  await cdn(p3, XML, "https://create.roblox.com");
  const store = p3.locator("#rx-create-download"); await store.getByRole("button", { name: "Download" }).waitFor();
  check("Creator Store: under Roblox's own buttons", await p3.evaluate(() => document.querySelector("#get").nextElementSibling?.id === "rx-create-download"));
  const [model] = await Promise.all([p3.waitForEvent("download"), store.getByRole("button", { name: "Download" }).click()]);
  check("Creator Store: saves the model", model.suggestedFilename() === "Blue hat.rbxmx", model.suggestedFilename());
  await b.set({ "item.assetTools": false }); await until(p3, "the button goes", async () => await store.count() === 0); check("Creator Store: off, live", true);
});
