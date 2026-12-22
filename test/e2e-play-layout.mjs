// MOCK ONLY: the Play button on game tiles (discover.quickPlay) on a made-up Charts page, with the built extension. Nothing reaches Roblox.
// The carousel clips overflow, and Roblox can reuse a tile for another game without moving the pointer.
// node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-play-layout.mjs
import path from "node:path"; import fs from "node:fs";
import { openBrowser } from "../next/test/browser.mjs";
import { until } from "../next/test/games/page.mjs";
import { captureLaunches, isLaunch, mockLaunch, TICKET } from "./launch-mock.mjs";

const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const settle = (get, want, ms = 2500) => until(get, want, "", ms).catch(() => {}); // the check after it says what is wrong
const PAGE = `<!doctype html><html><head><title>Charts</title><meta name="user-data" data-userid="777" data-name="me"><style>
    body{margin:0;font:14px Arial}ul{overflow:hidden;width:150px;margin:20px;padding:0}
    li{width:150px;height:240px;padding-right:14px;list-style:none}
    a{display:block;height:100%;color:inherit;text-decoration:none}
    .thumb{background:#bbb;height:150px}.game-card-info{margin-top:38px}
    .grid-tile,.featured-game-icon-container{width:347px}.featured-game-icon-container{height:195px;background:#bbb}
  </style></head><body class="rbx-body light-theme"><ul><li class="game-card"><a href="/games/11"><div class="thumb"></div>First game
    <div class="game-card-info">92% · 12K</div></a></li></ul>
    <li class="grid-tile"><a href="/games/22"><div class="featured-game-icon-container"></div>Second game<br>Sponsored</a></li></body></html>`;

let b;
try {
  // Only the Play button: the buttons on a tile's picture have a Play of their own and take over, and the Charts tools have suites of their own.
  b = await openBrowser({ settings: { "discover.quickPlay": true, "discover.tileButtons": false, "discover.playlists": false, "discover.hide": false, "discover.chartTools": false, "discover.likeRatio": false } });
  await b.ctx.addInitScript(captureLaunches());
  const page = await b.page("/charts", PAGE);
  const auth = await mockLaunch(page); // after the page's own routes: the newest answers first. The ticket comes after the CSRF handshake, like Roblox
  const play = page.getByRole("button", { name: "Play", exact: true }), lock = page.getByRole("button", { name: "Private servers", exact: true });
  for (const [card, column] of [[".game-card", ".thumb"], [".grid-tile", ".featured-game-icon-container"]]) {
    const picture = page.locator(column), tickets = auth.tickets.length;
    await picture.hover();
    await play.waitFor({ timeout: 5000 }); // the first tile also loads the code
    // the private servers' lock (discover.quickPlayPrivate, 2026-12-21) stands beside Play: together they are as wide as the picture
    await settle(async () => { const l = await lock.boundingBox(); return String(l.x + l.width); }, String(await picture.boundingBox().then((r) => r.x + r.width)));
    const p = await play.boundingBox(), l = await lock.boundingBox(), c = await picture.boundingBox();
    check(`${card}: Play starts where the picture starts, the lock ends where it ends, side by side without touching`, p.x === c.x && l.x + l.width === c.x + c.width && l.x - (p.x + p.width) === 4 && l.width === 36 && l.y === p.y && l.height === p.height, JSON.stringify({ p, l, c }));
    for (const [name, el] of [["Play", play], ["the lock", lock]]) check(`${card}: both ends of ${name} can be clicked inside the carousel`, await el.evaluate((btn) => {
      const r = btn.getBoundingClientRect();
      return [r.left + 5, r.right - 5].every((x) => btn.contains(document.elementFromPoint(x, r.top + r.height / 2)));
    }));
    // on the first tile nothing else of ROXTRA has brought the kit's colours yet: see-through buttons let the numbers under them show
    const paint = await Promise.all([play, lock].map((el) => el.evaluate((e) => getComputedStyle(e).backgroundColor)));
    check(`${card}: Play and the lock have a solid background of their own`, paint.every((c) => /^rgb\(/.test(c)) && paint[0] !== paint[1], paint.join(" / "));
    if (card === ".grid-tile") check(`${card}: Play ends with the picture, title and disclosure stay visible`, p.y + p.height === c.y + c.height, JSON.stringify({ p, c }));
    await page.screenshot({ path: path.join(OUT, `play-layout-${card.slice(1)}.png`) });
    await page.locator(card + " a").evaluate((a) => { a.href = "/games/33"; });
    await play.click();
    await page.waitForFunction(() => window.__launch.length > 0, null, { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => window.__launch.splice(0));
    check(`${card}: one launch, Roblox's own (roblox-player: with the ticket), for the game the tile shows now`, got.length === 1 && isLaunch(got[0], { request: "RequestGame", placeId: "33" }) && auth.tickets.length > tickets, JSON.stringify(got).replaceAll(TICKET, "<ticket>"));
    check(`${card}: the tile's own link is not followed`, new URL(page.url()).pathname === "/charts", page.url());
    // the "Opening Roblox…" notice: one, automatic server, never takes the focus, Esc closes it
    const notice = page.locator("#rx-launch"), box = page.locator(".k-ts").filter({ has: page.locator("#rx-launch") });
    await notice.first().waitFor({ timeout: 2500 }).catch(() => {});
    await settle(() => notice.count().then(String), "1"); // the notice before it may still be fading out
    check(`${card}: one notice`, (await notice.count()) === 1, String(await notice.count()));
    const said = await box.first().innerText({ timeout: 1000 }).catch(() => "");
    check(`${card}: it says "Opening Roblox…" and which server`, /Opening Roblox…[\s\S]*(?:Automatic|Public) server/.test(said), said);
    check(`${card}: the notice never takes focus`, await page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return !a?.closest(".k-ts"); }));
    await page.keyboard.press("Escape");
    check(`${card}: Escape closes the notice`, await notice.waitFor({ state: "detached", timeout: 2500 }).then(() => true, () => false));
    // without the lock Play has the picture's whole width
    await page.mouse.move(900, 700); await b.set({ "discover.quickPlayPrivate": false }); await lock.waitFor({ state: "detached", timeout: 5000 });
    await picture.hover(); await play.waitFor({ timeout: 5000 });
    await settle(async () => String((await play.boundingBox()).width), String(c.width));
    const alone = await play.boundingBox();
    check(`${card}: alone, Play is as wide as the picture and starts where it starts`, alone.x === c.x && alone.width === c.width && await lock.count() === 0, JSON.stringify({ alone, c }));
    await page.mouse.move(900, 700); await b.set({ "discover.quickPlayPrivate": true });
    await page.waitForTimeout(2100); // the same game pressed twice within 2 seconds starts once
  }
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await b?.close(); }
const ok = results.length > 0 && results.every(Boolean);
console.log(ok ? "\nALL PASS" : "\nSOME FAILED"); process.exit(ok ? 0 : 1);
