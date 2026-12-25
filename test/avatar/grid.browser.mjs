// The tools around Roblox's own item grid: search, filters, the preview that stays in view, and R6 without the warning.
//   node build.mjs --test && RX_OUT=dist-test node test/avatar/grid.browser.mjs
// Breaks if: a search asks Roblox for something, a filter hides everything when Roblox does not answer, the preview covers the items or can't be scrolled,
// or any dialog but the R6 question is answered.
import { avatarPage, PNG, run, until, world } from "./mocks.mjs";

const SHOTS = process.env.SHOTS ?? "test/shots/avatar", /* not in git */ NAMES = [[1, "Red Valkyrie"], [2, "Blue Cap"], [3, "Red Scarf"], ...Array.from({ length: 60 }, (_, i) => [100 + i, `Filler ${i}`])];
const cards = [...NAMES.map(([id, n]) => [id, n, PNG, "Asset"]), [2001, "Red outfit", PNG, "Outfit"]];
const DETAILS = "https://catalog.roblox.com/v1/catalog/items/details";
// the switch, and the dialogs it may open: window.ask is the inside of the next one. `kinds` press a button of another dialog by mistake?
const AFTER = `document.querySelector(".redraw-avatar").insertAdjacentHTML("beforebegin", '<div class="avatar-type-toggle-scale"><button role="switch" style="width:80px;height:32px">R6</button></div>');
window.pressed = []; window.show = (html) => { const d = document.createElement("div"); d.className = "foundation-web-dialog-overlay"; d.innerHTML = '<div role="dialog" class="foundation-web-dialog-content">' + html + "</div>"; d.style.cssText = "position:fixed;inset:auto 0 0 auto;padding:20px;background:#333"; d.onclick = (e) => { const b = e.target.closest("button"); if (b) { window.pressed.push(b.textContent + (e.isTrusted ? " by hand" : "")); d.remove(); } }; document.body.append(d); };
const YES = ' <button>Cancel</button><button class="bg-action-emphasis">Switch</button>'; window.R6 = "<h2>Warning</h2><p>R6 characters have limitations. If you switch, all unsupported items will be removed.</p>" + YES; window.ask = window.R6;
document.querySelector("[role=switch]").onclick = () => setTimeout(() => window.show(window.ask), 60);`;
const page = (over = "") => avatarPage({ cards, after: AFTER + over });
const shown = (p) => p.locator("li.item-card").evaluateAll((l) => l.filter((x) => x.checkVisibility()).length);
const shot = async (p, name) => { if (!SHOTS) return; await p.waitForTimeout(400); for (const mode of ["dark", "light"]) { await p.evaluate((m) => { document.body.className = `rbx-body ${m}-theme`; document.body.style.cssText = m === "light" ? "background:#fff;color:#202227" : ""; }, mode); await p.waitForTimeout(150); await p.screenshot({ path: `${SHOTS}/${name}-${mode}.png` }); } await p.evaluate(() => { document.body.className = "rbx-body dark-theme"; document.body.style.cssText = ""; }); };

await run("grid tools", {}, async (b, check, step) => {
  const w = world(); let asked = 0, fail = false;
  const details = async (q) => { asked++; return fail ? { status: 500 } : { json: { data: JSON.parse(q.postData()).items.filter((i) => i.id !== 159).map((i) => ({ id: i.id, itemType: "Asset", creatorName: i.id === 1 ? "Roblox" : "Bob", price: i.id === 1 ? 7 : i.id === 2 ? 0 : 10, isOffSale: i.id < 3, priceStatus: i.id === 2 ? "Off Sale" : undefined, ...(i.id === 1 ? { itemRestrictions: ["Limited"], lowestResalePrice: 5000 } : {}) })) } }; };
  const routes = { ...w.routes(), [DETAILS]: details };
  const p = await b.page("/my/avatar", page(), routes), bar = p.locator('[data-rx-slot="avatar/grid"]'), find = bar.getByRole("searchbox").or(bar.getByRole("textbox")).first(), note = bar.getByRole("status");

  await step("search", async () => {
    await find.waitFor(); await p.locator("#rx-side").getByRole("button", { name: "Save as outfit" }).waitFor();
    await find.fill("red"); await until(p, "three red ones", async () => await shown(p) === 3);
    check("the search says how many of what is loaded", /^3 of 64 loaded items/.test(await note.innerText()), await note.innerText());
    check("a search asks Roblox for nothing", asked === 0);
    await p.evaluate(() => { const li = document.querySelectorAll("li.item-card")[1].cloneNode(true); li.removeAttribute("data-rx-out"); window.flash = 0; document.querySelector("ul.item-cards-stackable").append(li); requestAnimationFrame(() => setTimeout(() => { window.flash = li.checkVisibility(); })); });
    await p.waitForTimeout(300); check("a card that comes later and can't match is never seen", await p.evaluate(() => window.flash) === false && await shown(p) === 3);
    await p.evaluate(() => document.querySelector("ul.item-cards-stackable").lastElementChild.remove());
    await shot(p, "search");
    await find.fill(""); await until(p, "all of them again", async () => await shown(p) === 64);
  });
  await step("hidden at first, as behind the full editor", async () => {
    const two = await b.page("/my/avatar", page('const box = document.querySelector(".right-panel"); box.style.display = "none"; setTimeout(() => { box.style.display = ""; }, 2500);'), routes);
    await two.locator(".right-panel").waitFor(); await two.locator('[data-rx-slot="avatar/grid"] input').waitFor({ timeout: 4000 }); check("the search is there once Roblox's items are", true); await two.close();
  });
  await step("the item column comes late, and is replaced later", async () => {
    const three = await b.page("/my/avatar", page('const right = document.querySelector(".right-panel"), col = right.querySelector(".tab-content"); col.remove(); setTimeout(() => right.append(col), 1500);'), routes), q = three.locator('[data-rx-slot="avatar/grid"] input').first();
    await q.waitFor({ timeout: 6000 }); await q.fill("red"); await until(three, "the search works in a late column", async () => await shown(three) === 3); await q.fill("");
    await three.evaluate(() => { const old = document.querySelector(".tab-content"), fresh = old.cloneNode(false); fresh.append(old.querySelector("ul.item-cards-stackable").cloneNode(true)); old.replaceWith(fresh); });
    await q.waitFor(); await q.fill("red"); await until(three, "and in a new one", async () => await shown(three) === 3); check("the line says so too", /^3 of 64/.test(await three.locator('[data-rx-slot="avatar/grid"]').getByRole("status").innerText())); await three.close();
  });
  await step("filters", async () => {
    await bar.getByRole("button", { name: "Filter" }).click(); const win = p.getByRole("dialog", { name: "Filters" });
    await win.getByLabel("Lowest price").fill("1000"); await until(p, "the Limited by its real price", async () => await shown(p) === 1);
    check("what Roblox says nothing about is counted, not guessed", /2 without details are hidden/.test(await note.innerText()), await note.innerText());
    check("the details come in groups", asked === 1, asked);
    check("nothing in the window is cut off", await win.evaluate((w) => { const r = w.getBoundingClientRect(); return [...w.querySelectorAll("input,button")].every((e) => e.getBoundingClientRect().right <= r.right); }));
    await shot(p, "filters");
    await win.getByLabel("Lowest price").fill(""); await win.getByLabel("Highest price").fill("5"); await until(p, "off sale at price 0 is not cheap", async () => await shown(p) === 0);
    await win.getByRole("button", { name: "Clear" }).click(); await until(p, "Clear", async () => await shown(p) === 64);
    check("Clear empties the fields", await win.getByLabel("Highest price").inputValue() === ""); await p.keyboard.press("Escape");
    await b.set({ "avatar.gridFilters": false }); await until(p, "no Filter button", async () => !await bar.getByRole("button", { name: "Filter" }).isVisible()); check("filters off: the search stays", await find.isVisible()); await b.set({ "avatar.gridFilters": true });
  });
  await step("another tab", async () => {
    await p.evaluate(() => { window.ul = document.querySelector("ul.item-cards-stackable"); window.ul.replaceWith(Object.assign(document.createElement("div"), { id: "skin", textContent: "Skin tone" })); });
    await until(p, "a tab without items has no search", async () => !await bar.isVisible());
    await p.evaluate(() => document.querySelector("#skin").replaceWith(window.ul)); await until(p, "it is back with the items", () => bar.isVisible()); check("the search follows Roblox's tabs", true);
  });
  await step("the preview stays", async () => {
    const at = () => p.evaluate(() => { const r = document.querySelector(".avatar-back").getBoundingClientRect(), c = document.querySelector(".right-wrapper").getBoundingClientRect(); return { top: r.top, clear: r.right <= c.left + 1 }; });
    await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(200); const far = await at(); check("in view after scrolling, beside the items", far.top >= 0 && far.top < 60 && far.clear, far); await shot(p, "sticky");
    await p.setViewportSize({ width: 1280, height: 480 }); await p.waitForTimeout(300); // the quick tools of #rx-side make the column taller than this
    await p.locator(".left-wrapper").hover(); await p.mouse.wheel(0, 2000); await p.waitForTimeout(400);
    const low = await p.evaluate(() => { const r = document.querySelector("#rx-side").getBoundingClientRect(); return { bottom: r.bottom, tall: innerHeight }; }); check("a small window: the quick tools under the preview can still be reached", low.bottom <= low.tall + 1, low); await shot(p, "sticky-small");
    await p.setViewportSize({ width: 1280, height: 900 }); await b.set({ "avatar.stickyPreview": false }); await p.evaluate(() => scrollTo(0, 900)); await until(p, "off: Roblox's own way", async () => (await at()).top < 0); check("off, live", true); await b.set({ "avatar.stickyPreview": true }); await p.evaluate(() => scrollTo(0, 0));
  });
  await step("R6 as it comes", async () => { await p.locator("[role=switch]").click(); await p.waitForTimeout(500); check("off: Roblox asks", await p.evaluate(() => window.pressed.length === 0 && !!document.querySelector(".foundation-web-dialog-overlay"))); });
  await p.close();

  fail = true; const p2 = await b.page("/my/avatar", page(`document.head.insertAdjacentHTML("beforeend","<style>.left-wrapper{position:sticky;top:20px}</style>")`), routes), bar2 = p2.locator('[data-rx-slot="avatar/grid"]');
  await step("Roblox does not answer", async () => { await bar2.getByRole("button", { name: "Filter" }).click(); await p2.getByLabel("Creator").fill("bob"); await until(p2, "said so", async () => /Couldn't load the item details/.test(await bar2.getByRole("status").innerText())); check("no answer: nothing is hidden", await shown(p2) === 64); });
  check("Roblox pins the preview itself: hands off", await p2.evaluate(() => !document.querySelector("[data-rx-pin]") && getComputedStyle(document.querySelector(".left-wrapper")).top === "20px"));
  await b.set({ "avatar.aved": true }); await until(p2, "one search: aved has its own", async () => !await bar2.isVisible()); check("with aved.recent there is no second search", true); await b.set({ "avatar.aved": false }); await p2.close();

  await step("R6 without the question", async () => {
    await b.set({ "avatar.r6NoWarn": true }); const p3 = await b.page("/my/avatar", page(), w.routes()), sw = p3.locator("[role=switch]"), pressed = () => p3.evaluate(() => window.pressed.join()), open = () => p3.locator(".foundation-web-dialog-overlay").count(), clear = () => p3.evaluate(() => { document.querySelectorAll(".foundation-web-dialog-overlay").forEach((d) => d.remove()); window.pressed = []; });
    await sw.click(); await until(p3, "answered", async () => await pressed() === "Switch"); check("your click on the switch answers it, once", await open() === 0);
    await p3.evaluate(() => { window.pressed = []; const now = window.show; window.show = (html) => { window.show = now; now(""); setTimeout(() => { document.querySelector(".foundation-web-dialog-content").innerHTML = html; }, 60); }; });
    await sw.click(); await until(p3, "a dialog that is filled a moment later", async () => await pressed() === "Switch"); check("filled later: answered too", await open() === 0);
    await p3.evaluate(() => window.show(window.R6)); await p3.waitForTimeout(400); check("look-alike 1: the same dialog without your click", await pressed() === "Switch" && await open() === 1); await clear(); await p3.waitForTimeout(1300);
    await p3.evaluate(() => document.querySelector("[role=switch]").click()); await p3.waitForTimeout(400); check("look-alike 2: after a script's click", await pressed() === "" && await open() === 1);
    await sw.click(); await p3.waitForTimeout(400); check("look-alike 3: with another dialog open", await pressed() === "" && await open() === 2); await clear();
    for (const [n, html] of [["4: it costs Robux", 'Buy the R6 bundle? <span class="icon-robux-16x16"></span>100 <button>Cancel</button><button class="bg-action-emphasis">Buy</button>'], ["5: something to fill in", 'R6: type DELETE <input><button>Cancel</button><button class="bg-action-emphasis">OK</button>'], ["6: not about R6", 'Delete this outfit? <button>Cancel</button><button class="bg-action-emphasis">Delete</button>']]) {
      await p3.waitForTimeout(1500); await p3.evaluate((x) => { window.ask = x; }, html); await sw.click(); await p3.waitForTimeout(400); check(`look-alike ${n}`, await pressed() === "" && await open() === 1, await pressed()); await clear();
    }
    await p3.close();
  });
});
