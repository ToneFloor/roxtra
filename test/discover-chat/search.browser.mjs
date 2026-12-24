// Suggestions in Roblox's search box. See world.mjs for how to run it.
// Breaks if: something is asked before the box has focus, a friend's empty name is shown, one press of a key is one request, an old answer beats a
// newer one, Enter without a pick stops Roblox's search, our list pushes Roblox's out of a low window, or friends' names are readable in streamer mode.
import { doc, ME, run, shown as whole, until } from "./world.mjs";

// Roblox's own list is fixed under the box and open while the box has focus and text (2026-12-17)
const nav = `<div id="header" style="height:60px;padding:12px 20px"><div id="right-navigation-header"><div class="navbar-search" role="search" style="width:420px"><form onsubmit="event.preventDefault();window.sent=(window.sent||0)+1"><input id="navbar-search-input" type="search" style="width:400px;height:36px"></form>
<ul class="new-dropdown-menu" style="display:none;position:fixed;top:60px;left:20px;width:600px;z-index:1020;margin:0;background:#222"><li style="height:40px"><a href="/discover/?keyword=x">in Games</a></li></ul></div></div></div><div id="content" style="height:600px"></div>
<script>const i=document.getElementById("navbar-search-input"),u=document.querySelector(".new-dropdown-menu"),s=()=>{u.style.display=document.activeElement===i&&i.value?"block":"none"};for(const t of["input","focus","blur"])i.addEventListener(t,()=>setTimeout(s));</script>`;
const FRIENDS = [{ id: 11, name: "nodwick", displayName: "Noda" }, { id: 12, name: "zed", displayName: "Zed" }];

await run("search", {}, async (b, check, step) => {
  const asked = [], note = (what, json) => (q) => { asked.push(what); return { json: typeof json === "function" ? json(new URL(q.url()), q) : json }; };
  const page = await b.page("/home", doc(nav), {
    [`https://friends.roblox.com/v1/users/${ME}/friends*`]: note("friends", { data: FRIENDS.map((f) => ({ id: f.id, name: "", displayName: "" })) }),
    "https://users.roblox.com/v1/usernames/users": note("exact", (_, q) => { const [name] = q.postDataJSON().usernames; return { data: name === "BannedGuy" ? [{ id: 66, name, displayName: "Banned Guy" }] : [] }; }),
    "https://users.roblox.com/v1/users/66": { id: 66, name: "BannedGuy", displayName: "Banned Guy", isBanned: true },
    "https://users.roblox.com/v1/users": note("names", { data: FRIENDS }),
    "https://apis.roblox.com/search-api/omni-search*": async (q) => { const u = new URL(q.url()), text = u.searchParams.get("searchQuery"), user = u.searchParams.get("verticalType") === "user"; asked.push(`${user ? "users" : "games"}:${text}`); if (text === "slow") await new Promise((r) => setTimeout(r, 1500));
      return { json: { searchResults: [{ contents: user ? [{ contentType: "User", contentId: 300, username: `${text}_fan`, displayName: `${text} fan` }] : [{ contentType: "Game", rootPlaceId: 5, universeId: 6, name: `${text} Simulator`, playerCount: 1200, totalUpVotes: 9, totalDownVotes: 1 }] }] } }; },
    "https://groups.roblox.com/v1/groups/search*": { data: [{ id: 7, name: "Nod Club", memberCount: 40 }] }, "https://catalog.roblox.com/v1/search/items/details*": { data: [{ id: 55, itemType: "Asset", name: "Nod Hat", price: 50 }] },
    "https://thumbnails.roblox.com/*": { data: [] }, "https://avatar.roblox.com/*": { errors: [] }, "https://apis.roblox.com/*": { errors: [] },
  });
  const input = page.locator("#navbar-search-input"), rows = page.getByRole("option"), texts = () => rows.allInnerTexts(), power = page.getByRole("option", { name: /Open in Power Search/ }), box = page.getByRole("combobox", { name: "Search Roblox" }), type = async (text) => { await input.click(); await input.fill(text); };
  await step("typing", async () => {
    await page.waitForTimeout(800); check("nothing is asked before the box is used", asked.length === 0, asked);
    await input.click(); await input.evaluate((e) => { for (const v of ["n", "no", "nod"]) { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); } }); // in one go: a slow computer pauses between real keys
    await until("all sources", async () => (await rows.count()) >= 6);
    const t = await texts();
    check("friends first, with the name that was looked up", /Noda[\s\S]*@nodwick/.test(t[0]), t);
    check("one search per source, not per letter", asked.filter((a) => a.startsWith("users:")).join() === "users:nod" && asked.filter((a) => a === "friends").length === 1, asked);
  });
  await step("place", async () => {
    await type("nod"); await until("rows", async () => (await rows.count()) >= 6);
    const ours = await page.getByRole("listbox", { name: "Suggestions" }).boundingBox();
    await until("Roblox's rows below ours", async () => (await page.locator(".new-dropdown-menu").boundingBox()).y >= ours.y + ours.height - 2);
    check("Roblox's own rows stay visible below ours", await page.getByText("in Games").isVisible());
    const size = page.viewportSize(); await page.setViewportSize({ width: 882, height: 440 }); await type("no"); await type("nod"); await until("rows", async () => (await rows.count()) >= 6); await page.waitForTimeout(400);
    const low = await page.getByRole("listbox", { name: "Suggestions" }).boundingBox();
    check("a low window keeps room for four of Roblox's rows, 40 px each", low.height >= 120 && low.y + low.height + 160 <= 441, low); await page.setViewportSize(size);
  });
  await step("streamer mode", async () => {
    await type("nod"); await until("rows", async () => (await rows.count()) >= 6); await b.set({ "streamer.preset": "recording" });
    await until("masked", () => rows.first().evaluate((e) => getComputedStyle(e).filter !== "none"));
    check("streamer mode hides friends", true); await b.set({ "streamer.preset": "off" });
  });
  await step("keyboard", async () => {
    await type("nod"); await until("rows", async () => (await rows.count()) >= 6); await page.keyboard.press("Enter"); check("Enter without a pick is Roblox's search", await page.evaluate(() => window.sent) === 1);
    await page.keyboard.press("ArrowDown"); check("arrow down picks our first row", await rows.first().getAttribute("aria-selected") === "true");
    for (let i = await rows.count(); i; i--) await page.keyboard.press("ArrowDown");
    check("past the last row nothing of ours is picked", await page.locator("[role=option][aria-selected=true]").count() === 0);
  });
  await step("old answers", async () => {
    await type("slow"); await until("the slow one is asked", () => asked.includes("users:slow")); await input.fill("fast");
    await until("the newer answer", async () => (await texts()).some((x) => x.includes("fast Simulator"))); await page.waitForTimeout(1600);
    check("an old answer never replaces a newer one", !(await texts()).some((x) => x.includes("slow")), await texts());
  });
  await step("banned account", async () => {
    await type("BannedGuy"); await page.getByText("Banned", { exact: true }).waitFor();
    check("a banned account has a tag and leads to its own page", /\/banned-users\/66\/profile$/.test(await rows.first().getAttribute("href")));
    await page.keyboard.press("Escape"); await page.getByRole("listbox", { name: "Suggestions" }).waitFor({ state: "hidden" });
  });
  await step("Power Search", async () => {
    await type("nod"); await until("the last row", async () => (await power.count()) === 1 && /Power Search/.test((await texts()).at(-1))); check("its row has a magnifier, not a letter", await power.locator(".pic svg").count() === 1 && !(await power.locator(".pic").innerText()).trim());
    await power.evaluate((e) => e.click()); await page.waitForTimeout(300); check("a script's click opens nothing", await page.getByRole("combobox", { name: "Search Roblox" }).count() === 0);
    await whole(power); await power.click(); await box.waitFor(); check("Power Search opens with the text", await box.inputValue() === "nod", await box.inputValue());
    await page.keyboard.press("Escape"); check("Escape empties the field first", await box.isVisible() && await box.inputValue() === ""); await page.keyboard.press("Escape"); await box.waitFor({ state: "hidden" });
  });
  await step("switched off", async () => {
    await b.set({ "search.navSuggest": false }); await until("gone", async () => !await page.locator(".rx-nsd-on").count());
    check("switched off without a reload", true);
  });
});
