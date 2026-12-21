// J3 Queue to join (node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-queuejoin.mjs), everything mocked: zero gamejoin/play-with-user calls,
// exactly one launch (Roblox's own: ticket + roblox-player:, launch-mock.mjs), no repeat, cancel stops polling, default OFF.
import { launchTempContext } from "./temp-profile.mjs";
import { mockLaunch, captureLaunches, isLaunch, TICKET } from "./launch-mock.mjs";
import { press, soon, steps } from "../next/test/servers/mock.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const step = steps(results);
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };

const ctx = await launchTempContext("rx-portB-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });

try {
  // ───────────── Part D: Queue to join, all mocked ─────────────
  {
    const page = await ctx.newPage(); const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    const stub = "<!doctype html><title>p</title><meta name='user-data' data-userid='10'><body style='font:16px sans-serif;margin:0'><div id='wrap'><div class='profile-platform-container'><div class='profile-header-overlay'><div style='height:90px;background:#456;color:#fff'>Header (stub) Target</div></div></div></div></body>";
    const JOB = "a1b2c3d4-1111-4222-8333-444455556666";
    let releasePresence;
    const pending = new Promise((resolve) => { releasePresence = resolve; });
    const bad = []; let presence = 0, mode = "offline";
    page.on("request", (r) => { if (/gamejoin|play-with-user|join-game-instance|join-game\b/i.test(r.url())) bad.push(r.method() + " " + r.url()); });
    await page.addInitScript(captureLaunches("__launches"));
    // the card's own link sits in a shadow root, where the listener above does not see it: a script-made click on it must not leave the page
    await page.addInitScript(() => addEventListener("click", (e) => { if (!e.isTrusted && e.composedPath().some((n) => n.matches?.("a[href^='roblox:']"))) e.preventDefault(); }, true));
    const auth = await mockLaunch(page, { handshake: false });
    let viewer = "10", relation = "Friends", reads = 0;
    await page.route(/^https:\/\/www\.roblox\.com(?:\/fr|\/pt-br)?\/users\/42\/profile/, (r) =>
      r.fulfill({ status: 200, contentType: "text/html", body: stub.replace("userid='10'", "userid='" + viewer + "'") }));
    await page.route(/^https:\/\/friends\.roblox\.com\/v1\/users\/\d+\/friends\/statuses\?userIds=42$/, (r) => {
      reads++;
      if (!r.request().url().includes("/users/10/")) return json(r, {}, 403);
      if (relation === "error") return json(r, {}, 503);
      const row = relation === "wrong" ? { id: 43, status: "Friends" } : { id: 42, status: relation };
      return json(r, { data: relation === "missing" ? [] : [row] });
    });
    // the name now comes from the lookup for many users, and the queue asks who is signed in right before it opens Roblox
    await page.route(/users\.roblox\.com\/v1\/users$/, (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre })
      : json(r, { data: JSON.parse(r.request().postData() ?? "{}").userIds?.includes(42) ? [{ id: 42, name: "target", displayName: "Target Player", hasVerifiedBadge: false }] : [] }));
    await page.route(/users\.roblox\.com\/v1\/users\/authenticated$/, (r) => json(r, { id: Number(viewer), name: "viewer", displayName: "Viewer" }));
    await page.route(/gamejoin\.roblox\.com/, (r) => r.fulfill({ status: 200, headers: cors, body: "{}" }));
    await page.route(/presence\.roblox\.com\/v1\/presence\/users/, (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
      if (!r.request().headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok", "access-control-expose-headers": "x-csrf-token" });
      presence++;
      const body = JSON.parse(r.request().postData() ?? "{}");
      const row = mode === "offline" ? { userPresenceType: 0, userId: 42, lastLocation: "Offline" }
        : mode === "nojoin" ? { userPresenceType: 2, userId: 42, lastLocation: "Hidden game", placeId: 111, rootPlaceId: 111, gameId: null }
          : { userPresenceType: 2, userId: 42, lastLocation: "Cool Game", placeId: 111, rootPlaceId: 100, gameId: JOB, universeId: 5 };
      const reply = () => json(r, { userPresences: body.userIds?.[0] === 42 ? [row] : [] });
      if (mode === "slow") releasePresence(reply); else return reply();
    });
    await page.route(/games\.roblox\.com\/v1\/games\/111\/servers\/Friend/, (r) =>
      json(r, { data: [{ id: JOB, playing: mode === "full" ? 5 : 4, maxPlayers: 5, players: [{ id: mode === "moved" ? 7 : 42 }] }] }));
    const launches = () => page.evaluate(() => window.__launches);
    const toggle = page.locator("#rx-qj [data-rx=toggle]"), status = page.locator("#rx-qj [data-rx=status]");
    /** Waits until the status line says this. */
    const says = async (re, ms = 5000) => { const t = await soon(() => status.textContent(), (x) => re.test(x ?? ""), ms); if (!re.test(t ?? "")) throw Error(`The status line says "${t}", not ${re}`); };

    let L = [];
    page.setDefaultTimeout(10_000);
    // default OFF
    await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    check("D: setting default OFF: no Queue card or lookups", !(await page.$("#rx-qj")) && reads === 0 && presence === 0);

    await setSettings({ "queueJoin.enabled": true, "queueJoin.interval": 5, "profileExtras.enabled": false, "tags.profile": false, "profile.wearing": false, "banned.profile": false, "peek.enabled": false });
    for (const state of ["self", "logged out", "NotFriends", "RequestSent", "RequestReceived", "unknown", "missing", "wrong", "error", "Friends"]) {
      viewer = state === "self" ? "42" : state === "logged out" ? "" : "10";
      relation = state;
      const before = reads;
      await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "load" });
      if (state === "Friends") {
        await page.waitForSelector("#rx-qj [data-rx=toggle]", { timeout: 10000 });
        check("D: confirmed friend read once", reads === before + 1);
        break;
      }
      if (viewer === "10") await soon(() => reads, (n) => n > before, 4000);
      await page.waitForTimeout(500);
      check("D: no Queue for " + state, !(await page.$("#rx-qj")) && presence === 0 &&
        reads === before + Number(viewer === "10"), "status reads " + (reads - before));
      if (state === "NotFriends") await page.screenshot({ path: path.join(OUT, "queuejoin-nonfriend.png") });
    }
    for (const locale of ["fr", "pt-br"]) {
      const before = reads;
      await page.goto("https://www.roblox.com/" + locale + "/users/42/profile");
      await page.waitForSelector("#rx-qj [data-rx=toggle]", { timeout: 8000 }).catch(() => {});
      check("D: friend on " + locale + " profile", reads === before + 1 && await page.locator("#rx-qj").isVisible());
    }
    const readsAtMount = reads;
    await page.waitForTimeout(1200);
    check("D: card shown with one-line explanation, no polling before clicking", presence === 0 && /opens Roblox once/.test(await page.locator("#rx-qj .card").innerText()));
    await page.screenshot({ path: path.join(OUT, "queuejoin-D1-idle.png") });

    await step("D: queue", async () => {
    await press(toggle);
    await says(/Target Player is offline/, 8000);
    check("D: queued: status visible, button says Leave queue", /Leave queue/.test(await page.textContent("#rx-qj [data-rx=toggle]")) && /Waiting for a seat/.test(await page.textContent("#rx-qj [data-rx=status]")));
    await page.screenshot({ path: path.join(OUT, "queuejoin-D2-queued.png") });
    });
    mode = "nojoin";
    await step("D: hidden game", async () => {
    await says(/can't join/, 12000);
    check("D: in a hidden/private game (no server id): keeps waiting, no launch", (await launches()).length === 0);
    });
    for (mode of ["full", "moved"]) await step("D: " + mode, async () => {
      await says(mode === "full" ? /Server full/ : /Cannot verify/, 12000);
      check("D: no launch when " + mode, !(await launches()).length);
    });
    mode = "joinable";
    await step("D: a seat", async () => {
    await page.waitForFunction(() => window.__launches.length > 0, null, { timeout: 15000 });
    L = await launches();
    check("D: exactly one launch: roblox-player: with a fresh ticket, RequestGameJob place 111 + the friend's server", L.length === 1 && isLaunch(L[0], { request: "RequestGameJob", placeId: "111", gameId: JOB }) && auth.tickets.length === 1, JSON.stringify(L).replace(TICKET, "<ticket>"));
    const notice = await page.textContent("#rx-qj [data-rx=notice]");
    check("D: card keeps ONE manual link (the deep link as href), no second opening message", notice.trim() === "Nothing happened? Click here to join." && await page.$$eval("#rx-qj [data-rx=manual]", (a) => a.length === 1 && a[0].getAttribute("href")) === `roblox://experiences/start?placeId=111&gameInstanceId=${JOB}`
      && !(await page.textContent("#rx-qj [data-rx=status]")).trim() && !(await page.$("#rx-qj [role=alert]")));
    await page.screenshot({ path: path.join(OUT, "queuejoin-D3-launched.png") });
    const pAtLaunch = presence;
    await page.waitForTimeout(13000);   // > 2 intervals
    check("D: no repeat: still ONE launch, polling stopped after launch", (await launches()).length === 1 && presence === pAtLaunch, `launches ${(await launches()).length}, presence ${presence} vs ${pAtLaunch}`);
    });
    check("D: ZERO gamejoin / play-with-user requests in the whole run", bad.length === 0, bad.join(" | "));

    // composed, like a real click: else the listener that keeps the page here never sees it, and Windows asks to open Roblox, over everything
    // the manual link: a real click launches again through Roblox's own launch with a NEW ticket request; a script click does nothing
    await step("D: the manual link", async () => {
    const tBefore = auth.tickets.length;
    await page.evaluate(() => { window.__launches = []; document.getElementById("rx-qj").shadowRoot.querySelector("[data-rx=manual]").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true })); });
    await page.waitForTimeout(500);
    check("D: a script-made click on the manual link asks no ticket", auth.tickets.length === tBefore);
    await page.evaluate(() => { window.__launches = []; });
    const pAtManual = presence;
    await press(page.locator("#rx-qj [data-rx=manual]"));
    await page.waitForFunction(() => window.__launches.some((u) => u.startsWith("roblox-player:")), null, { timeout: 5000 }).catch(() => {});
    const M = (await launches()).filter((u) => u.startsWith("roblox-player:"));
    check("D: manual link click = one more roblox-player: launch with a fresh ticket", M.length === 1 && isLaunch(M[0], { request: "RequestGameJob", placeId: "111", gameId: JOB }) && auth.tickets.length === tBefore + 1, JSON.stringify(await launches()).replaceAll(TICKET, "<ticket>") + ` tickets ${tBefore} -> ${auth.tickets.length}`);
    check("D: the manual link starts no polling", presence === pAtManual);
    });
    await page.evaluate((first) => { window.__launches = first ? [first] : []; }, L[0]); // the later checks count the queue's own launches
    // a new queue + cancel. The later counts start from what is there now: a part that stopped above must not fail them too
    const had = (await launches()).length;
    mode = "offline";
    await step("D: leave", async () => {
    await press(toggle);
    await says(/is offline/, 8000);
    const pBefore = presence;
    await press(toggle);
    check("D: Leave queue shows 'Left the queue'", await says(/Left the queue/, 2000).then(() => true, () => false));
    mode = "joinable";
    await page.waitForTimeout(12000);
    check("D: after cancel no more presence calls and no launch even though joinable now", presence === pBefore && (await launches()).length === had, `presence ${presence} vs ${pBefore}, launches ${(await launches()).length}`);
    });
    mode = "slow";
    await step("D: leave during a request", async () => {
    await press(toggle);
    const reply = await Promise.race([pending, page.waitForTimeout(3000).then(() => { throw Error("Missing presence request"); })]);
    await press(toggle);
    mode = "offline";
    await press(toggle);
    await reply();
    await says(/is offline/, 8000);
    await page.waitForTimeout(200);
    check("D: canceled response cannot launch after a restart", (await launches()).length === had);
    });
    check("D: queue polls do not repeat friendship lookup", reads === readsAtMount);
    check("D: still zero join requests", bad.length === 0, bad.join(" | "));
    check("D: no page errors", errs.length === 0, errs.join(";"));
    await page.close();
  }
} catch (e) { check("the script ran to its end", false, e.message); }
finally { await ctx.close(); }
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} checks passed`);
process.exit(bad ? 1 : 0);
