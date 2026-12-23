// Power Search. See world.mjs for how to run it.
// Breaks if: anything is asked before it opens, an old answer replaces a newer one, a quick Enter loses saved searches, or another account's shows.
import { answers, page as doc, put, run, still, stored, until, world } from "./world.mjs";

const HIST = "roxtra.searchHistory@10", game = (tag) => ({ searchResults: [{ contentGroupType: "Game", contents: [1, 2, 3].map((i) => ({ contentType: "Game", rootPlaceId: 100 + i, universeId: 200 + i, name: `${tag} ${i}`, playerCount: 5, totalUpVotes: 9, totalDownVotes: 1, creatorName: "c" })) }] });
await run("search", {}, async (b, check) => {
  const old = Array.from({ length: 20 }, (_, i) => ({ q: `saved ${i}`, at: 1_700_000_000_000 - i }));
  await put(b, { [HIST]: old, "roxtra.searchHistory@77": [{ q: "their secret", at: 1 }] });
  const slow = {}, omni = [], all = { ...answers(world()), "https://apis.roblox.com/search-api/omni-search*": async (q) => { const u = new URL(q.url()).searchParams, t = u.get("searchQuery"); omni.push(t); await still(slow[t] ?? 0); return { json: u.get("verticalType") === "game" ? game(t === "adopt me" ? "Final" : "Stale") : { searchResults: [] } }; } };
  const p = await b.page("/charts", doc("Charts", "<main style='height:1500px;padding:60px'><input id=box></main>"), all), asked = []; p.on("request", (r) => asked.push(r.url()));
  const input = p.locator(".rx-ps-in"), rows = p.locator("#rx-ps-list .rx-ps-row"), titles = () => p.locator("#rx-ps-list .rx-ps-t").allInnerTexts();
  await still(800); check("no second magnifier beside Roblox's own", await p.locator("#rx-ps-btn").count() === 0);
  await b.set({ "search.button": true }); await p.locator("#rx-ps-btn").waitFor(); check("whoever switches the button on has it", true); check("nothing asked before it opens", !asked.some((u) => /omni|window/.test(u)), asked);
  await p.locator("#box").focus(); await p.keyboard.type("k"); check("a plain key never opens it", await input.count() === 0);
  await p.keyboard.press("Control+k"); await input.waitFor(); check("the shortcut, also from a box", await p.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a?.className; }) === "rx-ps-in");
  await p.getByText("saved 0", { exact: true }).waitFor(); check("your searches, not another account's", !(await titles()).includes("their secret"));
  await p.keyboard.press("Escape"); await input.waitFor({ state: "detached" });

  const top = () => input.evaluate((e) => e.getBoundingClientRect().y);
  slow["adop"] = 900; slow["adopt me"] = 50; await p.locator("#rx-ps-btn").click(); await input.waitFor(); await still(500); const y = await top(); await p.keyboard.type("#adop", { delay: 30 }); await still(450); await p.keyboard.type("t me", { delay: 30 });
  await until("three rows", async () => (await titles()).filter((t) => t.startsWith("Final")).length === 3); await still(1200);
  check("the window keeps its place while the results come", Math.abs(await top() - y) < 1, [y, await top()]);
  check("the last text wins", (await titles()).every((t) => t.startsWith("Final")), await titles()); check("one request per text", omni.join() === "adop,adopt me", omni);
  const first = await rows.first().elementHandle(); await p.keyboard.press("ArrowDown"); check("arrows move, rows stay", await first.evaluate((e) => e.isConnected) && await rows.nth(1).getAttribute("aria-selected") === "true");
  await p.keyboard.press("ArrowUp"); await p.keyboard.press("ArrowUp"); check("up from the first goes to the last", await rows.last().getAttribute("aria-selected") === "true");
  await p.keyboard.press("Escape"); await still(500); check("Escape empties a filled box first, like every search field", await input.count() === 1 && await input.inputValue() === ""); await p.keyboard.press("Escape"); await input.waitFor({ state: "detached" });

  // typing faster than the window loads, the first time on a page
  await p.mouse.move(5, 700); await p.reload(); await p.locator("#rx-ps-btn").waitFor(); await p.locator("#box").focus(); await p.keyboard.press("Control+k"); await p.keyboard.type("#adxp"); await p.keyboard.press("Backspace"); await input.waitFor();
  check("what is typed while it loads goes into its box, not into the page", (await input.inputValue()).startsWith("#ad") && await p.locator("#box").inputValue() === "", [await input.inputValue(), await p.locator("#box").inputValue()]); await p.keyboard.press("Escape"); await p.keyboard.press("Escape");

  // Enter faster than the saved searches load, in a page that just opened
  await p.reload(); await p.locator("#rx-ps-btn").waitFor(); await p.keyboard.press("Control+k"); await input.waitFor(); await p.keyboard.insertText(">account settings"); await p.keyboard.press("Control+Enter");
  await until("the new search is saved", async () => (await stored(b, HIST))[0]?.q === ">account settings"); const now = await stored(b, HIST);
  check("a quick Enter loses none of the 20", now.length === 21 && old.every((o) => now.some((x) => x.q === o.q)), now.length);
  check("the other account's list is untouched", (await stored(b, "roxtra.searchHistory@77")).length === 1);

  await p.bringToFront(); await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await b.set({ "search.button": false }); await until("the button goes", async () => await p.locator("#rx-ps-btn").count() === 0); await p.keyboard.press("Control+k"); await input.waitFor(); check("without the button the shortcut still works", true);
  await p.keyboard.press("Escape"); await b.set({ "search.enabled": false }); await still(300); await p.keyboard.press("Control+k"); await still(500); check("off, live", await input.count() === 0);
});
