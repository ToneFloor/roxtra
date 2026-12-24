// The UGC Tester from its link. See world.mjs for how to run it. Roblox's 3D answers are not mocked, so it shows its error with "Try again" instead of a model.
// Breaks if: ids are not found, a bad link is taken, an item can't be removed, or anything is written to the avatar.
import { answers, page as doc, run, settled, still, until, world } from "./world.mjs";

await run("tester", {}, async (b, check, step) => {
  const w = world(), LIST = "https://catalog.roblox.com/v1/catalog/items/details", all = { ...answers(w), [LIST]: async (q) => ({ json: { data: q.postDataJSON().items.filter((i) => i.id < 1000).map((i) => ({ id: i.id, itemType: "Asset", assetType: i.id === 7 ? 13 : 8, name: `Hat ${i.id}` })) } }),
    "https://catalog.roblox.com/v1/bundles/900/details": { id: 900, items: [{ id: 21, type: "Asset" }, { id: 22, type: "Asset" }] } };
  const p = await b.page("/my/avatar#rx-ugc=5", doc("Avatar", "<div id=content style='padding:60px'>Avatar</div>"), all), box = p.locator("dialog"), rows = () => box.locator("li").evaluateAll((l) => l.map((e) => e.dataset.id).join());
  await box.locator("li[data-id='5']").waitFor(); check("the link opens it with that item", true);
  await step("add by hand", async () => {
    await box.locator("textarea").fill("7 https://www.roblox.com/bundles/900/x rubbish"); await p.keyboard.press("Enter");
    await box.locator("li[data-id='22']").waitFor(); check("ids and bundles, once each", await rows() === "5,7,21,22", await rows());
    check("what can't be worn says so", await box.locator("li[data-id='7'] [role=checkbox]").isDisabled());
  });
  await step("remove", async () => { await (await settled(box.getByRole("button", { name: "Remove Hat 21" }))).click(); await until("one less", async () => await rows() === "5,7,22"); check("remove", true); });
  await step("no model", async () => { await box.getByRole("button", { name: "Try again" }).first().waitFor({ timeout: 30_000 }); check("no model: it says why and offers another try", true); }); // two for a moment: the new one fades in over the old one
  await still(300); check("nothing was written to the avatar", !b.leaks.some((l) => /^(POST|PATCH|PUT|DELETE) .*(wear|set-|avatar\/v\d\/avatar\/)/.test(l)), b.leaks);
  await p.keyboard.press("Escape"); await box.waitFor({ state: "detached" }); check("Escape closes it", true);
});
