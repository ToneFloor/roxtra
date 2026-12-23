// A stand-in Roblox for this area's browser checks: signed in as 10, a top bar, and an answer for everything our pages ask. Only on the owner's PC:
//   node build.mjs --test && RX_OUT=dist-test node test/trades-money/<name>.browser.mjs
// The --test build opens the closed windows, so that a check can press Confirm the way a person would.
import fs from "node:fs";
import { openBrowser } from "../browser.mjs";
import { closeWelcome, steps } from "../discover-chat/world.mjs";

export { answer } from "../discover-chat/world.mjs";
export { v2 } from "./v2.mjs";

export const ME = 10, png = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
export const html = (content, { me = ME, robux = "12K+", css = "", light = false } = {}) => `<!doctype html><html><head><title>Roblox</title>${me ? `<meta name="user-data" data-userid="${me}" data-name="me" data-displayname="me">` : ""}<meta name="csrf-token" data-token="t">
  <style>body{margin:0;font:16px sans-serif;background:${light ? "#fff;color:#202227" : "#101114;color:#e6e6e6"}}.rbx-header{height:48px}.rbx-header ul{display:flex;justify-content:flex-end;gap:16px;list-style:none;margin:0;padding:12px}${css}</style></head>
  <body class="rbx-body ${light ? "light" : "dark"}-theme"><div id="header" class="rbx-header"><ul>${me ? `<li id="navbar-robux"><button><span class="icon-robux-28x28"></span><span id="nav-robux-amount" class="rbx-text">${robux}</span></button></li>` : ""}</ul></div><div id="content">${content}</div></body></html>`;
// Rolimons rows: [name, acronym, rap, value, default value, demand, trend, projected, hyped, rare, version]
export const ROLIMONS = { 1: ["Item 1", "I1", 1100, 1500, 1500, 3, 2, -1, -1, 1, 1], 2: ["Item 2", "", 900, -1, 900, 1, 0, -1, -1, -1, 1], 4: ["Item 4", "", 1000, 1200, 1200, 1, 2, 1, -1, -1, 1] };
export const thumbs = async (q) => { const u = new URL(q.url()), ids = [...u.searchParams].filter(([k]) => /Ids$/.test(k)).flatMap(([, v]) => v.split(",")); return { json: { data: ids.map((id) => ({ targetId: Number(id), state: "Blocked", imageUrl: null })) } }; };
/** Asked by most pages. The first match answers, so put your own in front. */
export const usual = {
  "https://users.roblox.com/v1/users/authenticated": { id: ME, name: "me", displayName: "me" },
  "https://economy.roblox.com/v1/users/10/currency": { robux: 12_345 },
  "https://thumbnails.roblox.com/*": thumbs,
  "https://apis.roblox.com/user-profile-api/*": async (q) => ({ json: { profileDetails: (q.postDataJSON()?.userIds ?? []).map((userId) => ({ userId, hasRobloxSubscription: true })) } }),
};
/** Fails when the wait ends without it. */
export const until = async (page, what, test, ms = 10_000) => { const end = Date.now() + ms; for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error(`Never happened: ${what}`); await page.waitForTimeout(100); } };
/** SHOTS=<folder> saves pictures; on GitHub always. */
export const SHOTS = process.env.SHOTS ?? (process.env.CI ? "test/shots/trades" : "");
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
export const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
export const stored = (b, key) => b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
export const store = (b, items) => b.worker.evaluate((o) => chrome.storage.local.set(o), items);

/** A failed check, or a step that stops, does not end the script: `checks(b, check, step)`. `rolimons`: false = it can't be reached. `b.rol.asked` counts the downloads. */
export async function run(name, { settings = {}, rolimons = true }, checks) {
  const b = await openBrowser({ settings });
  b.ctx.setDefaultTimeout(20_000); await closeWelcome(b.ctx); // a covered tab draws one frame a second
  b.rol = { asked: 0, up: rolimons };
  await b.ctx.route("https://api.rolimons.com/**", (r) => { b.rol.asked++; return b.rol.up ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ success: true, item_count: 3, items: ROLIMONS }) }) : r.fulfill({ status: 503, body: "" }); });
  let n = 0, bad = 0;
  const check = (what, ok, more = "") => { n++; if (!ok) { bad++; process.exitCode = 1; } console.log(`${ok ? "PASS" : "FAIL"} ${what}${ok ? "" : ` ${typeof more === "string" ? more : JSON.stringify(more)}`}`); };
  const step = steps(check, () => b.ctx.pages().at(-1));
  try {
    await step(name, () => checks(b, check, step));
    const sent = b.leaks.filter((l) => !/^(GET|OPTIONS) /.test(l) && /trades|block|favorite|purchase|transfer/i.test(l));
    check("nothing was sent that no check answered", !sent.length, sent);
    console.log(`${bad ? "FAIL" : "PASS"} ${name}: ${n - bad} of ${n} checks. Not mocked, so refused: ${b.leaks.length}`); for (const l of new Set(b.leaks)) console.log(`  ${l}`);
  } finally { await b.close(); }
}
