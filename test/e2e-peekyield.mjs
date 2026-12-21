// The hover peek must never cover Roblox's own friend hover card (Home carousel: game + Join). Offline: every request is mocked.
//   node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-peekyield.mjs   (real Brave: add RX_BROWSER=brave and --import ./test/brave-preload.mjs)
import path from "node:path";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome } from "../next/test/discover-chat/world.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const ctx = await launchTempContext("rx-peekyield-", {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 800 }, args: [
    "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=127.0.0.1:9",
    "--proxy-bypass-list=<-loopback>", "--disable-quic", `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const failures = [];
const check = (name, ok, extra = "") => { console.log(ok ? "PASS" : "FAIL", name, extra); if (!ok) failures.push(name); };
const watchdog = setTimeout(() => { console.log("FAIL watchdog\n\nSOME FAILED"); process.exit(1); }, 120000);
const headers = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true" };
let body = "";
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
  await ctx.route(/^https?:/, (r) => {
    const req = r.request(), p = new URL(req.url()).pathname;
    if (req.isNavigationRequest()) return r.fulfill({ contentType: "text/html", body });
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: { ...headers, "access-control-allow-headers": "content-type,x-csrf-token" } });
    const json = (d) => r.fulfill({ headers, json: d });
    if (p.endsWith("/avatar")) return json({ assets: [], playerAvatarType: "R6", bodyColors: {} });
    if (p === "/v1/users") return json({ data: JSON.parse(req.postData()).userIds.map((id) => ({ id, name: "friend" + id, displayName: "Friend " + id })) }); // names come by id, in one batch
    return json({ data: [] });
  });
  await closeWelcome(ctx);
  await sw.evaluate((s) => chrome.storage.local.set({ "roxtra.settings": s }), { "peek.enabled": true, "peek.delay": 150, "peek.outfits": true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  // A Home friends tile plus Roblox's own hover card, portaled to <body> with position:fixed right below the avatar, like the
  // owner's screenshot. cls = the card's class; lateMs = how long after the hover Roblox opens it.
  const visit = async ({ left = 40, cls = "friend-tile-dropdown", lateMs = 60, wrap = false } = {}) => {
    body = `<!doctype html><html><head><meta name="user-data" data-userid="10"><style>
      body{margin:0;font:14px Arial;background:#191a1d;color:#eee}.friends-carousel-tile{position:absolute;top:60px;left:${left}px;width:100px}
      .avatar-card-link{display:block;width:96px;height:96px;border-radius:50%;background:#555}
      #pop{position:fixed;display:none;width:300px;height:150px;background:#232527;border-radius:8px;padding:12px;box-sizing:border-box}
      #join{display:block;margin-top:40px;width:100%;height:40px;background:#335fff;color:#fff;border:0;border-radius:8px}
    </style></head><body class="dark-theme"><div class="friends-carousel-tile"><button id="friend-tile-button" class="options-dropdown" type="button">
      <a class="avatar-card-link" href="https://www.roblox.com/users/101/profile"></a></button></div>
      ${wrap ? "<div>" : ""}<div id="pop" class="${cls}"><a href="https://www.roblox.com/users/101/profile">shu…</a> Game name<button id="join" type="button">Join</button></div>${wrap ? "</div>" : ""}
      <script>const t=document.querySelector('.friends-carousel-tile'),pop=document.getElementById('pop');let timer;
      t.addEventListener('mouseenter',()=>{timer=setTimeout(()=>{const r=t.getBoundingClientRect();pop.style.left=Math.max(4,Math.min(r.left,innerWidth-304))+'px';pop.style.top=(r.top+100)+'px';pop.style.display='block'},${lateMs})});
      document.getElementById('join').addEventListener('click',e=>e.target.dataset.clicked='1');</script></body></html>`;
    await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" });
  };
  const state = () => page.evaluate(() => {
    const j = document.getElementById("join").getBoundingClientRect(), pop = document.getElementById("pop").getBoundingClientRect();
    const peek = document.getElementById("rx-peek"), pr = peek?.getBoundingClientRect();
    const shown = !!peek?.matches(":popover-open") && getComputedStyle(peek).visibility !== "hidden";
    const hit = document.elementFromPoint(j.left + j.width / 2, j.top + j.height / 2);
    const overlap = !!pr && pr.left < pop.right && pr.right > pop.left && pr.top < pop.bottom && pr.bottom > pop.top;
    return { shown, joinHit: hit?.id === "join", overlap, inView: !!pr && pr.left >= 0 && pr.right <= innerWidth && pr.top >= 0 && pr.bottom <= innerHeight, side: pr && pr.left >= pop.right ? "right" : pr && pr.right <= pop.left ? "left" : "other" };
  });
  const hoverAvatar = async () => { await page.hover(".avatar-card-link"); await page.locator("#rx-peek:popover-open .name", { hasText: "Friend 101" }).waitFor(); await page.waitForTimeout(450); };

  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
    }
  };
  let s; // set in one step, used in another
  await step("beside Roblox's card", async () => {
    await visit();
    await hoverAvatar();
    s = await state();
    check("peek opens next to Roblox's card", s.shown && s.side === "right" && s.inView, JSON.stringify(s));
    check("Join button not covered (elementFromPoint = Join)", s.joinHit && !s.overlap);
  });

  await step("Roblox's card comes late", async () => {
    await visit({ lateMs: 700 }); // Roblox opens its card after ours is already up
    await hoverAvatar();
    await page.waitForTimeout(700);
    s = await state();
    check("late Roblox card: peek moves out of the way", s.shown && s.joinHit && !s.overlap, JSON.stringify(s));
  });

  await step("at the right edge", async () => {
    await visit({ left: 1150 }); // no room on the right
    await hoverAvatar();
    s = await state();
    check("right edge: peek goes left of Roblox's card, in view", s.shown && s.side === "left" && s.joinHit && s.inView, JSON.stringify(s));
  });

  await step("the pointer goes into Roblox's card", async () => {
    await visit();
    await hoverAvatar();
    await page.hover("#join");
    await page.waitForTimeout(350); // it fades out first
    check("pointer into Roblox's card closes the peek", !(await state()).shown);
    await page.click("#join");
    check("Join click reaches Roblox", await page.evaluate(() => document.getElementById("join").dataset.clicked === "1"));
    await page.hover("#pop a");
    await page.waitForTimeout(500);
    check("links inside Roblox's card don't open a peek", !(await state()).shown);
  });

  await step("a card of an unknown class", async () => {
    await visit({ cls: "unknown-card" }); // Roblox renames its classes: a portaled floating card is still respected
    await hoverAvatar();
    s = await state();
    check("unknown class, portaled card: still not covered", s.shown && s.joinHit && !s.overlap, JSON.stringify(s));
  });

  await step("break test", async () => {
    // Break tests: the probe must be able to fail. A card ROXTRA can't recognise (unknown class, not portaled) is covered
    // (the old behaviour), and with no Roblox card the peek still opens straight below the avatar.
    await visit({ cls: "unknown-card", wrap: true });
    await hoverAvatar();
    s = await state();
    check("break test: unrecognised card IS covered (probe can fail)", s.shown && !s.joinHit && s.overlap, JSON.stringify(s));
  });
  await step("no Roblox card", async () => {
    await visit({ lateMs: 60000 });
    await hoverAvatar();
    check("no Roblox card: peek directly below avatar", await page.evaluate(() => {
      const a = document.querySelector(".avatar-card-link").getBoundingClientRect(), p = document.getElementById("rx-peek").getBoundingClientRect();
      return Math.abs(p.top - (a.bottom + 8)) < 2 && Math.abs(p.left - a.left) < 2;
    }));
  });
  await step("no errors", async () => {
    check("no page errors", !errors.length, errors.join(" | "));
  });
} catch (e) {
  check("exception", false, e.message);
} finally {
  clearTimeout(watchdog);
  await ctx.close();
}
console.log(failures.length ? "\nSOME FAILED" : "\nALL PASS");
process.exit(failures.length ? 1 : 0);
