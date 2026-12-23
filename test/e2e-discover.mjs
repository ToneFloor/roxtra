// Discovery tools. Everything runs against the LIVE public pages, logged out (no account, no mocks):
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-discover.mjs
//   Part A  /charts : bar, lazy requests, like-ratio tooltip, sort + filter, hide, playlists
//   Part B  /games/<id> : the removed Event reminders section stays gone, Playlist button.
//           Its events are mocked (one live, one upcoming), only to prove nothing asks for them. RX_GAME_HTML=<file> replays a saved copy of the page instead of loading it.
// Nothing here changes a Roblox account; all state is the extension's own chrome.storage.local.
// The pages are public logged-out pages, but every page gets a stand-in <meta name="user-data" data-userid="10"> so the extension sees "account 10":
// hidden games, playlists, bookmarks, reminders and playtime are per account (key@<id>). Account 77 shares the browser; its data must never apply.
import { launchTempContext, makeTempProfile, removeTempProfile } from "./temp-profile.mjs";
import { answer, closeWelcome, shown as whole, steps, until } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-dc-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const ME = 10, OTHER = 77;
const get = (k, who = ME) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key], `${k}@${who}`);
const put = (o, who = ME) => sw.evaluate(async (v) => { await chrome.storage.local.set(v); }, Object.fromEntries(Object.entries(o).map(([k, v]) => [`${k}@${who}`, v])));
const del = (k, who = ME) => sw.evaluate(async (key) => { await chrome.storage.local.remove(key); }, `${k}@${who}`);
const ignorable = (e) => /rbxcdn\.com/.test(e.stack || "");
const parseCount = (t) => { const m = /^([\d.,]+)\s*([KMB])?/i.exec(t.trim()); if (!m) return null; return Math.round(Number(m[1].replace(/,/g, "")) * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[2] || "").toUpperCase()] || 1)); };
const errs = [];
const go = async (p, url) => { for (let i = 0; ; i++) { try { return await p.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 }); } catch (e) { if (i >= 4) throw e; await new Promise((r) => setTimeout(r, 8000)); } } }; // the network here drops the odd connection
const newPage = async () => { const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  // in the head before the body comes, like Roblox's own: who is signed in is read when a feature starts
  await p.addInitScript(() => { const add = () => { if (!document.head) return false; const m = document.createElement("meta"); m.setAttribute("name", "user-data"); m.dataset.userid = "10"; document.head.append(m);
    const st = document.createElement("style"); st.textContent = "#navigation-container{display:none!important}"; document.head.append(st); return true; };
    if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); } });
  // Roblox's window is only out of sight: it still hears Escape and cancels it, and then the browser doesn't close OUR window. It can't cancel it now.
  // (The page has its own event objects: what our code does with the same key is not touched.)
  await p.addInitScript(() => addEventListener("keydown", (e) => { if (e.key !== "Escape" || !document.getElementById("e2e-no-window")) return; let off = false; Object.defineProperty(e, "defaultPrevented", { get: () => off }); e.preventDefault = () => { off = true; }; }, true));
  await p.addLocatorHandler(p.locator(WINDOW).first(), () => clear(p), { noWaitAfter: true }); // it may also come later: closed before the next press
  p.on("pageerror", (e) => { if (!ignorable(e)) errs.push(e.message); }); return p; };
/** Roblox opens its own window over the page ("Updated Agreements" since 2026-12, a login window at other times). While it is open the rest of the
 *  page is hidden from screen readers (so from getByRole) and takes no presses. Close it with its X or Escape. The agreements have neither, and a
 *  script accepts nothing: then it is only put out of sight. */
const WINDOW = '.foundation-web-dialog-overlay[data-state="open"]';
/** Roblox marks everything beside its window, at every depth: the marked parts, and whatever holds the page's content or something of ours. */
const uncover = (p) => p.evaluate(() => { for (const e of document.querySelectorAll("[aria-hidden=true],[inert]")) if (e.parentElement === document.body || e.hasAttribute("data-aria-hidden") || e.matches("#content,main") || e.querySelector("#content,main,li.game-card,[data-rx-slot],[data-rx-tools],#rx-gx-pl")) { e.removeAttribute("aria-hidden"); e.removeAttribute("inert"); } });
const clear = async (p) => {
  if (await p.locator("#e2e-no-window").count()) { await uncover(p); return; } // it did not close before: it is out of sight on this page
  const it = p.locator(WINDOW); if (!(await it.count())) return;
  const says = (await it.first().innerText({ timeout: 2000 }).catch(() => "")).replace(/\s+/g, " ").slice(0, 80), gone = () => it.first().waitFor({ state: "detached", timeout: 1500 }).then(() => true, () => false);
  let how = "X"; await it.getByRole("button", { name: /^(close|dismiss)/i }).first().click({ timeout: 1500 }).catch(() => {});
  if (!(await gone())) { how = "Escape"; await p.keyboard.press("Escape"); if (!(await gone())) { how = "force";
    await p.evaluate(() => { const st = document.createElement("style"); st.id = "e2e-no-window"; st.textContent = ".foundation-web-dialog-overlay{display:none!important}body{pointer-events:auto!important}"; document.head.append(st); }); await uncover(p); } }
  console.log(`   note: Roblox's own window closed (${how}): ${says}`);
};
/** Until `at` shows, with Roblox's window closed whenever it comes. */
const shows = async (p, at, ms = 40000) => { for (const end = Date.now() + ms; ;) { await clear(p); if (await at.waitFor({ timeout: 1000 }).then(() => true, () => false)) return; if (Date.now() > end) { await at.waitFor({ timeout: 1000 }); return; } } };
/** The kit's windows and menus, found by role and name. */
const kit = (p) => { const menu = p.getByRole("menu"), pop = p.getByRole("dialog", { name: "Add to playlist" });
  return { pop,
    async choose(button, name, role = "menuitem") { const it = menu.getByRole(role, { name, exact: true }); await whole(button); await button.click(); await whole(it); await it.click(); await menu.waitFor({ state: "detached" }); },
    /** "New playlist" in the popover: the text box only appears after the press. */
    async create(name) { const b = pop.getByRole("button", { name: "New playlist" }), t = pop.getByPlaceholder("Name, then Enter"); await whole(b); await b.click(); await whole(t); await t.fill(name); await t.press("Enter"); const box = pop.getByRole("checkbox", { name: new RegExp(`^${name}`) }); await box.waitFor(); await until("ticked", () => box.isChecked()); },
    async close(at) { await p.keyboard.press("Escape"); await at.waitFor({ state: "detached" }); } }; };
const tmp = makeTempProfile("rx-dc-file-");
try {
  await closeWelcome(ctx);
  // this file checks Charts' own small + and X buttons: the tile hover buttons (which replace them) have their own test, e2e-tiles.mjs
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "discover.tileButtons": false } }); });
  const step = steps(check, () => ctx.pages().at(-1));
  // ───────────── Part A: /charts ─────────────
  await step("Charts page", async () => {
    const a = await newPage();
    const calls = { ownSorts: 0, nativeSorts: 0, votes: 0, voteIds: 0, icons: 0, events: 0 };
    a.on("request", (r) => { const u = r.url();
      if (/explore-api\/v1\/get-sorts/.test(u)) { /cpuCores=/.test(u) ? calls.nativeSorts++ : calls.ownSorts++; }
      const v = /games\.roblox\.com\/v1\/games\/votes\?universeIds=([\d,]+)/.exec(u); if (v) { calls.votes++; calls.voteIds += v[1].split(",").length; if (v[1].split(",").length > 100) calls.votes += 1000; }
      if (/virtual-events/.test(u)) calls.events++; });
    await go(a, "https://www.roblox.com/discover");
    const bar = a.locator("[data-rx-tools]"), K = kit(a), CARD = "li.game-card", sort = bar.getByRole("button", { name: /^Sort/ });
    const pick = async (name) => { const it = a.getByRole("option", { name, exact: true }); await whole(sort); await sort.click(); await whole(it); await it.click(); await a.getByRole("option").first().waitFor({ state: "detached" }); };
    // a live page: when it doesn't work, say whether Roblox's part or ours is missing
    await a.waitForSelector(CARD, { timeout: 40000 }).then(() => shows(a, sort)).catch(async (e) => { throw new Error(`${e.message}\nThe page: ${JSON.stringify(await a.evaluate(() => {
      const n = (s) => document.querySelectorAll(s).length, first = document.querySelector('li.game-card,div[id="collection-carousel-item"]')?.getBoundingClientRect();
      return { url: location.href, title: document.title, covered: document.hidden, header: n(".games-list-header"), cards: n("li.game-card"), signedInCards: n('div[id="collection-carousel-item"]'), first: first && [first.x, first.y, first.width, first.height].map(Math.round), slots: [...document.querySelectorAll("[data-rx-slot]")].map((x) => x.getAttribute("data-rx-slot")), row: n("[data-rx-tools]"), buttons: [...document.querySelector("[data-rx-tools]")?.shadowRoot?.querySelectorAll("button") ?? []].map((x) => `${x.textContent}${x.hidden ? " (off)" : ""}`), hiddenBy: document.querySelector("[data-rx-tools]")?.closest("[aria-hidden=true],[inert]")?.id ?? null, windows: [...document.querySelectorAll("[role=dialog],.foundation-web-dialog-overlay")].map((x) => x.textContent.slice(0, 80)) };
    }))}`); });
    check("/discover (logged out) lands on /charts and the bar mounts", /\/charts\?/.test(a.url()), a.url());
    // one line with Roblox's own filters, behind them (DESIGN: our tools stand in Roblox's row)
    const [row, own] = await a.evaluate(() => { const b = document.querySelector("[data-rx-tools]"), p = b.parentElement, pill = [...p.children].find((e) => e !== b && !e.matches("[data-rx-slot]") && e.getBoundingClientRect().width); return [p.matches(".games-page-container .filter-items-container") && p.lastElementChild === b, !!pill && pill.getBoundingClientRect().left < b.getBoundingClientRect().left]; });
    check("bar is the last thing in Roblox's own row of filters", row && own, `${row} ${own}`);
    const filter = a.getByRole("dialog", { name: "Filter these games" }), least = filter.getByRole("textbox", { name: "Min players" }), find = filter.getByRole("searchbox", { name: "Name" });
    await step("the bar", async () => {
      await bar.getByRole("button", { name: "Roulette", exact: true }).waitFor().catch(() => {}); // another feature puts it in our bar
      const btns = await bar.getByRole("button").allTextContents();
      await sort.click(); await whole(a.getByRole("option").first()); const sorts = await a.getByRole("option").allTextContents(); await K.close(a.getByRole("option").first());
      await bar.getByRole("button", { name: /^Filter/ }).click(); await least.waitFor();
      const fields = [await find.count(), await least.count(), await filter.getByRole("textbox", { name: "Min rating (%)" }).count()]; await K.close(filter);
      check("bar has playlists, sort, direction, filters, hidden and Roulette, and not the old Surprise me button", !btns.some((t) => /surprise/i.test(t)) && ["Playlists", "Roblox order", "Filter", "Hidden", "Roulette"].every((n) => btns.some((t) => t.includes(n))) && ["Roblox order", "Most players", "Fewest players", "Highest rating", "Lowest rating", "Name: A to Z", "Name: Z to A"].every((n) => sorts.includes(n)) && fields.join() === "1,1,1", [btns, sorts, fields].join(" / "));
    });
    await step("votes", async () => {
      await a.waitForTimeout(2500);
      check("no get-sorts call from ROXTRA before Roulette is opened", calls.ownSorts === 0, JSON.stringify(calls));
      check("votes were fetched in batches (<=100 ids each), far fewer calls than cards", calls.votes >= 1 && calls.votes < 20 && calls.voteIds >= 5, `calls=${calls.votes} ids=${calls.voteIds}`);
      const LIKED = `${CARD} .vote-percentage-label[title*='liked']`;
      await a.waitForSelector(LIKED, { timeout: 15000 });
      const total = await a.locator(CARD).count(), decorated = await a.locator(`${CARD}:has([title*='liked'])`).count();
      check("only cards near the screen are decorated (lazy)", decorated > 0 && decorated < total, `decorated ${decorated} of ${total}`);
      const tip = await a.$eval(LIKED, (e) => ({ t: e.title, label: e.textContent }));
      const exact = Number(/([\d.]+)% liked/.exec(tip.t)?.[1]);
      check("like-ratio tooltip: exact one-decimal ratio consistent with Roblox's rounded-down label", Math.floor(exact) === parseInt(tip.label), `${tip.label} -> ${tip.t}`);
      await a.screenshot({ path: path.join(OUT, "dc-charts.png") });
    });
    // sort + filter (first carousel)
    const firstList = () => a.evaluate(() => {
      const ul = document.querySelector("li.game-card").parentElement;
      return [...ul.children].filter((li) => getComputedStyle(li).display !== "none").map((li) => ({
        order: Number(li.style.order || 0), name: li.querySelector(".game-card-name")?.textContent ?? "",
        players: li.querySelector(".playing-counts-label")?.textContent ?? "", rating: li.querySelector(".vote-percentage-label")?.textContent ?? "", u: li.querySelector("a.game-card-link")?.id }))
        .sort((x, y) => x.order - y.order);
    });
    const orig = await firstList();
    let L;
    await step("sort", async () => {
      await pick("Most players");
      L = await firstList();
      let pl = L.map((x) => parseCount(x.players));
      check("sort by players, high to low", pl.length > 5 && pl.every((v, i) => i === 0 || (pl[i - 1] ?? 0) >= (v ?? 0)), pl.slice(0, 8).join(","));
      check("sorting changed the order but not the set of cards", L.map((x) => x.u).sort().join() === orig.map((x) => x.u).sort().join() && L.map((x) => x.u).join() !== orig.map((x) => x.u).join());
      await pick("Fewest players");
      L = await firstList(); pl = L.map((x) => parseCount(x.players));
      check("sort by players, low to high", pl.every((v, i) => i === 0 || (pl[i - 1] ?? 0) <= (v ?? 0)), pl.slice(0, 8).join(","));
      await pick("Highest rating");
      await a.waitForTimeout(500);
      L = await firstList(); const rt = L.map((x) => parseInt(x.rating));
      check("sort by rating, high to low", rt.every((v, i) => i === 0 || rt[i - 1] >= v), rt.slice(0, 10).join(","));
      await pick("Name: A to Z");
      L = await firstList();
      const wrongAt = L.findIndex((x, i) => i > 0 && L[i - 1].name.localeCompare(x.name, undefined, { sensitivity: "base", numeric: true }) > 0); // numbers count as numbers: "Game 2" before "Game 10" (core/format.ts byName)
      check("sort by name, A to Z", L.length > 5 && wrongAt < 0, (wrongAt < 0 ? L.slice(0, 4) : L.slice(wrongAt - 1, wrongAt + 1)).map((x) => x.name).join(" | "));
      await pick("Roblox order");
      L = await firstList();
      check("default restores Roblox's order and clears CSS order", L.map((x) => x.u).join() === orig.map((x) => x.u).join() && (await a.$$eval("li.game-card", (e) => e.every((x) => x.style.order === ""))));
    });
    await step("filter", async () => {
      await bar.getByRole("button", { name: /^Filter/ }).click();
      await least.fill("50000");
      await a.waitForTimeout(600);
      L = await firstList();
      check("min players 50000 hides cards below it (from the label)", L.length > 0 && L.length < orig.length && L.every((x) => (parseCount(x.players) ?? 0) >= 50000), `${L.length}/${orig.length}`);
      const status = await bar.getByRole("status").textContent();
      check("status line says how many are filtered out", /\d+ filtered out/.test(status), status);
      await a.screenshot({ path: path.join(OUT, "dc-filter.png") });
      await least.fill("");
      const word = orig[2].name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((w) => w.length > 2)[0] ?? orig[2].name.slice(0, 3);
      await find.fill(word.toUpperCase());
      await a.waitForTimeout(600);
      L = await firstList();
      check("name filter is case-insensitive and keeps only matches", L.length >= 1 && L.every((x) => x.name.toLowerCase().includes(word.toLowerCase())), `"${word}" -> ${L.length}`);
      await find.fill("");
      await a.waitForTimeout(600);
      check("clearing the filter brings everything back", (await firstList()).length === orig.length);
      await K.close(filter);
    });
    const named = async (name) => ((await get("roxtra.playlists"))?.lists ?? []).find((l) => l.name === name);
    const win = a.getByRole("dialog", { name: "Playlists", exact: true }), tab = win.getByRole("button", { name: /^Weekend/ }), rows = win.locator(".items .row"), gameNames = () => rows.locator("a").allTextContents();
    const file = path.join(tmp, "export.json");
    let st, wk, u1;
    /** The playlists window, on "Weekend" when there is one. A step that failed leaves it closed. */
    const openLists = async () => { if (!(await win.count())) { await bar.getByRole("button", { name: /^Playlists/ }).click(); await win.waitFor(); } if (await named("Weekend")) { await whole(tab); await tab.click(); } };
    const more = (n) => rows.nth(n).getByRole("button", { name: /^More for / });
    const idOf = (card) => card.locator("a.game-card-link").getAttribute("id"), copies = (u) => a.locator(`${CARD}:has(a.game-card-link[id="${u}"])`);
    const press = async (card, name) => { await a.mouse.move(5, 5); await card.hover(); const b = card.getByRole("button", { name }); await whole(b); await b.click(); };
    const shownCopies = (u) => copies(u).evaluateAll((l) => l.filter((x) => getComputedStyle(x).display !== "none").length);
    const goes = (u) => until("every copy is gone", async () => (await copies(u).count()) > 0 && (await shownCopies(u)) === 0).then(() => true, () => false);
    const comes = (u) => until("every copy is back", async () => (await shownCopies(u)) === (await copies(u).count())).then(() => true, () => false);
    const first = a.locator(CARD).first(), hiddenList = a.getByRole("dialog", { name: "Hidden games" });
    const hid = await idOf(first);
    /** A step that stopped half-way must not leave a window or a filter in the way of the next ones. */
    const fresh = async () => { if (await a.locator("dialog[open]").count() || !(await bar.getByRole("button", { name: "Filter", exact: true }).count())) { await go(a, a.url()); await shows(a, sort); } };
    await fresh();
    await step("hide", async () => {
      // hide
      await press(first, /^Hide /);
      check("hide X removes the card from the page (every copy of it)", await goes(hid));
      const hstore = await get("roxtra.hiddenGames");
      check("hidden list stored locally", !!hstore?.items?.[hid], JSON.stringify(hstore).slice(0, 120));
      check("button counts it", (await bar.getByRole("button", { name: "Hidden (1)", exact: true }).count()) === 1);
      await go(a, a.url());
      await shows(a, bar.getByRole("button", { name: "Hidden (1)", exact: true }));
      await a.waitForTimeout(500);
      check("still hidden after a reload", await goes(hid));
      await bar.getByRole("button", { name: /^Hidden/ }).click();
      await hiddenList.waitFor();
      await a.screenshot({ path: path.join(OUT, "dc-hidden.png") });
      const back = hiddenList.getByRole("button", { name: "Unhide", exact: true }); await whole(back); await back.click();
      check("Unhide brings it back and empties the stored list", (await comes(hid)) && Object.keys((await get("roxtra.hiddenGames"))?.items ?? {}).length === 0);
      await K.close(hiddenList);
    });
    await del("roxtra.hiddenGames"); await fresh();
    await step("block list", async () => {
      // block list (keyword + creator rules kept next to the hidden games; same key)
      const nm = await first.evaluate((l) => l.querySelector(".game-card-name")?.getAttribute("title") ?? "");
      // the first run of 4+ letters or digits: always a plain substring of the name, even for "Blox-Fruits" or "Pokémon" (stripping punctuation could build a word the name does not contain)
      const blockWord = nm.toLowerCase().match(/[a-z0-9]{4,}/)?.[0];
      if (blockWord) {
        await bar.getByRole("button", { name: /^Hidden/ }).click();
        const open = hiddenList.getByRole("button", { name: /^Block list/ }); await open.waitFor();
        check("Block list opens from the Hidden menu", (await open.count()) === 1);
        await whole(open); await open.click();
        const win = a.getByRole("dialog", { name: "Block list" }), kw = win.getByRole("textbox", { name: "Keyword" }), cr = win.getByRole("textbox", { name: "Creator" });
        await whole(kw); await kw.fill(blockWord); await kw.press("Enter");
        check("the card whose name gave the keyword is hidden", await goes(hid), `word="${blockWord}" name="${nm}" stored=${JSON.stringify((await get("roxtra.hiddenGames"))?.keywords)}`);
        check("a blocked keyword hides every card with it in the name, and is stored as a lower-case word", (await get("roxtra.hiddenGames"))?.keywords?.includes(blockWord) && await a.$$eval("li.game-card", (l, w) => l.every((c) => !(c.querySelector(".game-card-name")?.getAttribute("title") ?? "").toLowerCase().includes(w) || getComputedStyle(c).display === "none"), blockWord));
        await win.getByRole("tab", { name: "Creators" }).click(); await whole(cr);
        await cr.fill("https://evil.example/users/1/profile"); await cr.press("Enter");
        const no = win.getByRole("alert").filter({ hasText: /Paste a profile/ }); await no.waitFor().catch(() => {});
        check("a creator that is not a roblox.com link or a plain name is refused with a message", (await no.count()) === 1 && !(await get("roxtra.hiddenGames"))?.creators?.length);
        await cr.fill("https://www.roblox.com/users/156/profile"); await cr.press("Enter");
        const chip = win.getByRole("button", { name: /^Remove / }); await chip.waitFor();
        check("a creator link is stored by id", (await get("roxtra.hiddenGames"))?.creators?.some((c) => c.id === 156 && c.type === "User"));
        await a.screenshot({ path: path.join(OUT, "dc-blocklist.png") });
        await whole(chip); await chip.click(); await chip.waitFor({ state: "detached" });
        await win.getByRole("tab", { name: "Keywords" }).click();
        const wordChip = win.getByRole("button", { name: `Remove ${blockWord}`, exact: true }); await whole(wordChip); await wordChip.click();
        check("removing the keyword brings the cards back", (await comes(hid)) && !(await get("roxtra.hiddenGames"))?.keywords?.includes(blockWord));
        await K.close(win);
      }
    });
    await del("roxtra.hiddenGames"); await fresh();
    await step("playlists from cards", async () => {
      // playlists from cards. The built-in Bookmarks list is first in every popup and may or may not be stored yet: always address a list by NAME, never by position.
      await press(first, /^Add .* to a playlist$/);
      await K.create("Weekend");
      check("add popover: new playlist created and the experience put in it", (await named("Weekend"))?.items?.length === 1);
      await a.screenshot({ path: path.join(OUT, "dc-addpop.png") });
      await K.close(K.pop);
      u1 = await idOf(first);
      const second = a.locator(`${CARD}:not(:has(a.game-card-link[id="${u1}"]))`).first();
      await press(second, /^Add .* to a playlist$/);
      const weekend = K.pop.getByRole("checkbox", { name: /^Weekend/ }); await whole(weekend); await weekend.check();
      await until("saved", async () => (await named("Weekend"))?.items.length === 2).catch(() => {});
      st = await get("roxtra.playlists");
      wk = st.lists.find((l) => l.name === "Weekend");
      check("second card added to the same playlist", wk.items.length === 2 && wk.items[0].universeId === Number(u1), JSON.stringify(wk.items.map((i) => i.name)));
      await K.close(K.pop);
      check("Playlists button counts them", (await bar.getByRole("button", { name: "Playlists (1)", exact: true }).count()) === 1, (await bar.getByRole("button").allTextContents()).join());
    });
    await fresh();
    await step("playlists window", async () => {
      await openLists(); // it opens on the built-in Bookmarks list
      await until("both rows", async () => (await rows.count()) === 2).catch(() => {});
      check("overlay lists both experiences", (await rows.count()) === 2 && (await gameNames()).join() === wk.items.map((i) => i.name).join(), (await gameNames()).join());
      await until("pictures", () => rows.locator(".pic").evaluateAll((l) => l.length === 2 && l.every((x) => /^url\(/.test(x.style.backgroundImage))), 15000).then(() => check("overlay icons loaded", true), () => check("overlay icons loaded", false));
    });
    await step("note and order", async () => {
      await openLists(); await whole(more(0)); await K.choose(more(0), "Add a note");
      const note = rows.first().getByRole("textbox"); await note.fill("try this one"); await note.press("Tab"); // leaving the field saves
      await until("note", async () => (await named("Weekend")).items[0].note === "try this one").catch(() => {});
      await K.choose(more(0), "Move down");
      await until("moved", async () => (await named("Weekend")).items[1].universeId === Number(u1)).catch(() => {});
      wk = await named("Weekend");
      check("note saved and move-down reorders the list", wk.items[1].universeId === Number(u1) && wk.items[1].note === "try this one", wk.items.map((i) => i.note).join("|"));
      await a.screenshot({ path: path.join(OUT, "dc-playlists.png") });
    });
    await step("export", async () => {
      await openLists();
      const [dl] = await Promise.all([a.waitForEvent("download"), K.choose(win.getByRole("button", { name: "Import or export" }), "Export all playlists")]);
      await dl.saveAs(file);
      const exp = JSON.parse(fs.readFileSync(file, "utf8"));
      check("export downloads roxtra-playlists.json with the lists", dl.suggestedFilename() === "roxtra-playlists.json" && exp.kind === "playlists" && exp.lists.find((l) => l.name === "Weekend")?.items.length === 2);
    });
    await step("delete a playlist", async () => {
      await openLists();
      const ask = a.getByRole("alertdialog"), del1 = async (say) => { await K.choose(win.getByRole("button", { name: "More for Weekend", exact: true }), "Delete"); await ask.waitFor(); const said = await ask.innerText(); await answer(ask, say); return said; }, gone = () => until("deleted", async () => !(await named("Weekend"))).catch(() => {});
      check("delete a playlist with games in it: asks first, and says how many go", /with 2 games in it/.test(await del1("Cancel")) && (await named("Weekend"))?.items.length === 2);
      await del1("Delete"); await gone();
      const back = a.getByRole("status").filter({ hasText: "Weekend deleted" }).getByRole("button", { name: "Undo" }); await whole(back); await back.click();
      await until("back", async () => (await named("Weekend"))?.items.length === 2).catch(() => {});
      check("Undo brings the playlist back with its games", (await named("Weekend"))?.items.length === 2);
      await whole(tab); await tab.click();
      await del1("Delete"); await gone();
      check("delete playlist removes it from the store", !(await get("roxtra.playlists")).lists.some((l) => l.name === "Weekend"));
    });
    await step("import", async () => {
      await openLists();
      const input = win.locator("input[type=file]");
      await input.setInputFiles(file);
      await until("imported", async () => (await named("Weekend"))?.items.length === 2).catch(() => {});
      await whole(tab); await tab.click();
      await until("both rows", async () => (await rows.count()) === 2).catch(() => {});
      wk = await named("Weekend");
      check("import restores the playlist with its notes and order", wk?.items.length === 2 && wk.items[1].note === "try this one" && (await rows.count()) === 2);
      fs.writeFileSync(file, "{nope");
      await input.setInputFiles(file);
      const wrong = a.getByRole("alert").filter({ hasText: /not a JSON/ }); await wrong.waitFor().catch(() => {});
      check("importing a bad file shows an error and keeps the data", (await wrong.count()) === 1 && (await get("roxtra.playlists")).lists.filter((l) => l.name === "Weekend").length === 1);
      await K.close(win);
    });
    await del("roxtra.playlists");
    check("no page errors on Charts", errs.length === 0, errs.join(" | ").slice(0, 300));
    await a.close();
  });

  await step("game page", async () => {
    // ───────────── Part B: game page (events are gone, playlist button) ─────────────
    const b = await newPage();
    const calls2 = { events: 0, counters: 0 };
    // Count only requests started by ROXTRA's own code (CDP initiator stack in a chrome-extension:// script): Roblox's page
    // sometimes makes the same events call itself, which must not count as ours.
    const cdp2 = await b.context().newCDPSession(b); await cdp2.send("Network.enable");
    const fromExt = (e) => JSON.stringify(e.initiator?.stack ?? {}).includes("chrome-extension://");
    cdp2.on("Network.requestWillBeSent", (e) => { if (e.initiator?.type === "preflight" || !fromExt(e)) return; const u = e.request.url; if (/virtual-events\/v1\/universes\/\d+\/virtual-events\?/.test(u)) calls2.events++; if (/rsvps\/counters/.test(u)) calls2.counters++; });
    const GAME = "https://www.roblox.com/games/920587237/Adopt-Me", html = process.env.RX_GAME_HTML;
    if (html) await b.route((u) => u.href === GAME, (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: fs.readFileSync(html, "utf8") }));
    const at = (h) => new Date(Math.floor(Date.now() / 60000) * 60000 + h * 3600e3).toISOString();
    const mock = { events: [{ id: "9001", title: "Winter Festival", eventTime: { startUtc: at(-1), endUtc: at(24) } }, { id: "9002", title: "New Year; Countdown, live", eventTime: { startUtc: at(120), endUtc: at(122) } }].map((e) => ({ ...e, subtitle: "Pets", description: "", eventStatus: "active", universeId: 383310974 })) };
    const api = (r, body) => r.fulfill({ status: r.request().method() === "OPTIONS" ? 204 : 200, headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "content-type": "application/json" }, body: r.request().method() === "OPTIONS" ? "" : JSON.stringify(body) });
    await b.route(/virtual-events\/v1\/universes\/\d+\/virtual-events\?/, (r) => api(r, { data: mock.events }));
    await b.route(/rsvps\/counters/, (r) => api(r, { counters: { going: 1234 } }));
    await b.setViewportSize({ width: 1280, height: 420 }); // Description is below the fold
    await go(b, GAME);
    await shows(b, b.locator("#rx-gx-pl"));
    await b.locator(".game-description-container").scrollIntoViewIfNeeded(); await b.waitForTimeout(2500);
    check("Event reminders section is gone: nothing added to About, no events request", (await b.locator("#rx-ev").count()) === 0 && calls2.events === 0, JSON.stringify(calls2));
    // add to playlist from the game page
    const G = kit(b);
    await clear(b); await b.click("#rx-gx-pl");
    await G.create("From game page");
    const st = await get("roxtra.playlists");
    const gp = st.lists.find((l) => l.name === "From game page")?.items?.[0];
    check("game page add: stored with universe and root place", gp?.universeId === 383310974 && gp.rootPlaceId === 920587237, JSON.stringify(gp));
    await b.screenshot({ path: path.join(OUT, "dc-game-add.png") });
    await G.close(G.pop);
    await del("roxtra.playlists");
    check("no page errors on the game page", errs.length === 0, errs.join(" | ").slice(0, 300));
  });
} catch (e) { check("ran to its end", false, e.stack); } finally { await ctx.close(); removeTempProfile(tmp); }
const bad = results.filter((x) => !x).length;
console.log(`${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
