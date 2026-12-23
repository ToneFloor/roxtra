// The built extension in a real, headless Chromium, with every request answered here. Nothing reaches Roblox: what no route answers fails,
// and is listed in `leaks`. Run it on the owner's PC, or in Cloud for one short check.
//   const b = await openBrowser({ settings: { "games.badges": true } });
//   const page = await b.page("/games/1818/x", "<div id=content>...</div>", { "https://games.roblox.com/v1/games*": { data: [] } });
//   ...page is a Playwright page... await b.close();
import path from "node:path";
import { launchTempContext } from "./temp-profile.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,DELETE", "access-control-expose-headers": "x-csrf-token" };
const toRegex = (glob) => new RegExp("^" + glob.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*/g, ".*") + "$");

/** For evaluate(): every match, also inside open roots. `await page.evaluate(deep, ".rx-card")` gives their texts. */
export const deep = (selector) => { const out = []; const go = (root) => { for (const e of root.querySelectorAll("*")) { if (e.matches(selector)) out.push(e.textContent); if (e.shadowRoot) go(e.shadowRoot); } }; go(document); return out; };

export async function openBrowser({ settings = {}, ext = EXT, viewport = { width: 1280, height: 900 }, args = [], launch } = {}) {
  const open = () => launchTempContext("rx-next-", { ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, headless: false } : { channel: "chromium", headless: true }), viewport,
    args: [...(process.env.CHROMIUM ? ["--headless=new", "--no-sandbox"] : []), `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--host-resolver-rules=MAP * ~NOTFOUND", ...args] }, launch);
  const leaks = [], errors = [];
  let ctx = await open(), worker, set;
  const started = async () => ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 25_000 });
  try {
    // On a busy computer about one start in thirty comes without the extension's worker: say so and open another browser, once.
    worker = await started().catch(async () => { console.log("No worker after 25 s: another browser."); await ctx.close(); ctx = await open(); return started(); });
    set = (patch) => worker.evaluate(async (p) => { const k = "roxtra.settings", g = await chrome.storage.local.get(k); await chrome.storage.local.set({ [k]: { ...g[k], ...p } }); }, patch);
    // A new install takes back two old defaults, once: a setting written before that would be lost.
    await worker.evaluate(async () => { for (let i = 0; i < 100 && !(await chrome.storage.local.get("roxtra.settingsMigrated"))["roxtra.settingsMigrated"]; i++) await new Promise((r) => setTimeout(r, 50)); });
    if (Object.keys(settings).length) await set(settings);
  } catch (err) {
    await ctx.close().catch(() => {});
    throw err;
  }
  const give = async (r, answer) => {
    const a = typeof answer === "function" ? await answer(r.request()) : { json: answer };
    return r.fulfill({ status: a.status ?? 200, headers: { ...cors, "content-type": "application/json", ...a.headers }, body: a.body ?? JSON.stringify(a.json ?? {}) });
  };
  // This one the worker asks for every tab: it gets the answer of the newest page.
  let newest = [];
  await ctx.route("https://groups.roblox.com/v2/groups?*", (r) => { const hit = newest.find(([re]) => re.test(r.request().url())); return hit ? give(r, hit[1]) : r.fallback(); });
  return {
    ctx, worker, leaks, errors, set, close: () => ctx.close(),
    /** `html`: the body, or a whole document. `routes`: { "url glob": answer }, an answer being JSON, or (request) => ({ status?, json?, headers? }). */
    async page(address, html, routes = {}) {
      const page = await ctx.newPage(), list = Object.entries(routes).map(([g, a]) => [toRegex(g), a]);
      newest = list;
      page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.route(/^https?:/, async (r) => {
        const q = r.request(), url = q.url();
        if (q.resourceType() === "document") return r.fulfill({ contentType: "text/html; charset=utf-8", body: /<html|<!doctype/i.test(html) ? html : `<!doctype html><html><head><title>mock</title></head><body class="rbx-body dark-theme">${html}</body></html>` });
        const hit = list.find(([re]) => re.test(url));
        if (!hit && url.includes("/search-landing-page-api/")) return r.abort(); // Home asks this at its start, whatever is on the page
        if (!hit) { leaks.push(`${q.method()} ${url}`); return r.abort(); }
        if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
        return give(r, hit[1]);
      });
      await page.goto(new URL(address, "https://www.roblox.com").href, { waitUntil: "load" });
      return page;
    },
  };
}
