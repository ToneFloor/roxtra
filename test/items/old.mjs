// What the old item page scripts in test/ share on the real extension: a page, an answer for all of Roblox, and a way to hold an answer back.
import { chromium } from "playwright";
import { openBrowser } from "../browser.mjs";

export const ME = 42;
/** A whole document. `me: null`: signed out. */
export const doc = (body, { me = ME, title = "Demo", css = "" } = {}) => `<!doctype html><html><head><title>${title} - Roblox</title>${me ? `<meta name="user-data" data-userid="${me}" data-name="me" data-displayname="Me">` : ""}<meta name="csrf-token" data-token="t">
<style>body{margin:0;font:14px/20px Arial,sans-serif;background:#fff;color:#202227}${css}</style></head><body class="rbx-body light-theme">${body}</body></html>`;
/** `await gate.shut` waits until somebody calls `gate.open()`. */
export const gate = () => { let open; const shut = new Promise((go) => { open = go; }); return { shut, open }; };
/** `reply(path, query, request)` answers for every Roblox API; what it returns is the JSON, `status(403)` is a refusal. `calls` lists what was asked. */
export const status = (code, json = { errors: [] }) => ({ refused: { status: code, json } });
export const roblox = (reply, calls = []) => ({ "https://*.roblox.com/*": async (q) => { const u = new URL(q.url()); calls.push(`${q.method()} ${u.pathname}${u.search}`); const a = await reply(u.pathname, decodeURIComponent(u.search), q); return a?.refused ?? { json: a ?? {} }; } });
/** Holds every answer whose address matches until `wait` ends; `asked` lists those addresses. */
export const held = (routes, match, wait, asked = []) => Object.fromEntries(Object.entries(routes).map(([glob, a]) => [glob, async (q) => { if (match.test(q.url())) { asked.push(q.url()); await wait; } return typeof a === "function" ? a(q) : { json: a }; }]));

/** What someone can read, also inside open roots and in the order of the slots. */
export const words = (page, selector = "body") => page.locator(selector).first().evaluate((top) => {
  const out = [];
  const go = (n) => {
    if (n.nodeType === 3) return void out.push(n.data);
    if (n.nodeType === 1) {
      if (/^(STYLE|SCRIPT|TEMPLATE)$/.test(n.tagName)) return;
      if (n.tagName === "SLOT" && n.assignedNodes().length) return n.assignedNodes().forEach(go);
      if (getComputedStyle(n).display !== "contents" && !n.checkVisibility()) return;
    }
    (n.shadowRoot ?? n).childNodes.forEach(go);
  };
  go(top);
  return out.join(" ").replace(/\s+/g, " ");
});
/** Runs text as code where the content scripts live: the page's own world has another `navigator.clipboard`, `document.hidden` and other prototypes. */
export async function inExtension(page, code) {
  const cdp = await page.context().newCDPSession(page); let id = 0;
  cdp.on("Runtime.executionContextCreated", ({ context }) => { if (context.origin.startsWith("chrome-extension://")) id = context.id; });
  await cdp.send("Runtime.enable");
  const a = await cdp.send("Runtime.evaluate", { expression: code, contextId: id, awaitPromise: true, returnByValue: true });
  await cdp.detach();
  if (a.exceptionDetails) throw new Error(a.exceptionDetails.exception?.description ?? "failed in the extension's world");
  return a.result.value;
}
/** Is the focus inside this element, roots and slots included? */
export const hasFocus = (at) => at.evaluate((el) => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; for (let x = a; x; x = x.assignedSlot ?? x.parentNode ?? x.host) if (x === el) return true; return false; });
/** true as soon as `test` holds, false when the time is over: for check(), which then says what is missing. */
export const soon = async (test, ms = 10_000) => { for (const end = Date.now() + ms; ;) { if (await test()) return true; if (Date.now() > end) return false; await new Promise((r) => setTimeout(r, 50)); } };

/** A press waits until the control is really to be seen. The kit drops a press on something that is still less than half faded in, on purpose, and
 *  Playwright counts that as visible already. The same limit as in the kit's guard, so a control that stays faint still fails. */
export function patient(ctx) {
  const teach = (page) => {
    const kind = Object.getPrototypeOf(page.locator("html")), click = kind.click;
    if (kind.patient) return;
    kind.patient = true;
    kind.click = async function (o = {}) {
      for (const end = Date.now() + 3000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
        const shown = await this.evaluate((el) => {
          let sum = 1;
          for (let e = el; e; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) { sum *= Number(getComputedStyle(e).opacity); if (e.matches(":modal,:popover-open")) break; }
          return el.isConnected && sum >= 0.5;
        }, null, { timeout: o.timeout }).catch((e) => { if (e.name === "TimeoutError" || /strict mode/.test(e.message)) throw e; return false; });
        if (shown) break;
      }
      return click.call(this, o);
    };
  };
  if (ctx.pages()[0]) teach(ctx.pages()[0]); else ctx.once("page", teach);
}

/** The extension at one window size, with the settings and saved data of one part of a script. Starts from nothing every time. */
export async function browser(viewport) {
  // 3D needs WebGL: a headless browser without a graphics card only has it when it is asked for
  const launch = chromium.launchPersistentContext;
  chromium.launchPersistentContext = (dir, o) => launch.call(chromium, dir, { ...o, args: [...o.args, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const b = await openBrowser({ viewport }).finally(() => { chromium.launchPersistentContext = launch; }), errors = [];
  b.ctx.on("weberror", (e) => errors.push(String(e.error()?.stack ?? e.error())));
  b.ctx.setDefaultTimeout(10_000); patient(b.ctx);
  const fresh = (settings = {}, data = {}) => b.worker.evaluate(async ([s, d]) => { await chrome.storage.local.clear(); await chrome.storage.local.set({ "roxtra.settings": s, ...d }); }, [settings, data]);
  return { ...b, errors, fresh, stored: (key) => b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key) };
}

/** For the scripts that read the real roblox.com.
 *  `part(name, run)`: gets a new tab; one that stops does not stop the next. After many visits Roblox answers 429: to the page (/request-error), or to
 *  single questions, and then the parts of the card that need them stay away. That is not ROXTRA's failure: a part that failed that way starts again
 *  after a minute, at most twice, and only its last run counts. The same for a visit where Roblox never sent the page or one of its scripts; a page
 *  that came whole and still hangs can be ours, so that counts at once. The names of what failed are said once more at the very end.
 *  `step(name, run)`: inside a part, for what the rest of the part does not need. `go`: a visit, never two within five seconds. */
export function live(ctx, { rest = 60_000 } = {}) {
  const results = [], errs = [], blank = ctx.pages()[0]; let now = results, refused = "", last = 0, lost = [];
  const failed = [];
  process.on("exit", () => { for (const name of failed) console.log(`  FAILED: ${name}`); });
  patient(ctx);
  const waiting = new Map(); // per tab: what the page can't start without and Roblox has not sent yet
  ctx.on("page", (p) => {
    const open = new Set(); waiting.set(p, open);
    p.on("request", (r) => { if (/^(document|script)$/.test(r.resourceType()) && /(^|\.)(roblox|rbxcdn)\.com$/.test(new URL(r.url()).hostname)) open.add(r); });
    p.on("response", (r) => open.delete(r.request())); p.on("requestfailed", (r) => open.delete(r)); // not "requestfinished": a page that hangs never says that
    p.on("framenavigated", (f) => { if (f === p.mainFrame() && /\/request-error/.test(f.url())) refused = "429 for /request-error"; });
    p.on("response", (r) => { const u = new URL(r.url()); if (r.status() === 429 && u.hostname.endsWith(".roblox.com")) refused ||= `429 for ${u.host}${u.pathname}`; });
    p.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack || "") && e.message !== "undefined") errs.push(e.message); }); // Roblox's scripts end promises with nothing when an answer is lost, also without ROXTRA
  });
  const check = (name, ok, more = "") => { now.push(!!ok); if (!ok) (now === results ? failed : lost).push(name); console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${more}`); };
  const step = async (name, run) => { try { await run(); } catch (e) { check(`${name}: ran to its end`, false, String(e.stack).split("\n").slice(0, 8).join("\n")); } };
  const go = async (page, path) => { await new Promise((r) => setTimeout(r, Math.max(0, last + 5000 - Date.now()))); last = Date.now();
    const still = () => [...waiting.get(page) ?? []].map((r) => r.url().split("?")[0]), slow = []; const t = setTimeout(() => slow.push(...still()), 29_000); // read before the timeout: that ends the requests
    try { await page.goto(`https://www.roblox.com${path}`, { waitUntil: "domcontentloaded", timeout: 30_000 }); }
    catch (e) { if (e.name === "TimeoutError" && slow.length) refused ||= `no answer for ${slow[0]}`; throw e; }
    finally { clearTimeout(t); } };
  const part = async (name, run) => {
    for (let left = 2; ; left--) {
      console.log(`── ${name}`); now = []; lost = []; refused = "";
      const page = await ctx.newPage();
      await step(name, () => run(page));
      for (const p of ctx.pages()) if (p !== blank) await p.close();
      const bad = now.includes(false);
      if (!bad || !refused || !left) { if (bad && refused) console.log(`   Roblox still limits this computer (${refused}): this part proves nothing yet. Run it again later`); break; }
      console.log(`   Roblox limits this computer (${refused}), so this run of the part does not count. Again in ${rest / 1000} s`);
      await new Promise((r) => setTimeout(r, rest));
    }
    results.push(...now); failed.push(...lost); now = results;
  };
  return { check, step, part, go, results, errs };
}
/** Signed in, for a page of the real site: Roblox writes who you are in the head, before the page itself. The sign-in is made up, so Roblox opens its
 *  login dialog over the page. That goes away, with everything it does to the page behind it: hidden from screen readers, deaf to the mouse. */
export const signIn = (page, id = 10) => page.addInitScript((me) => {
  const add = () => { if (!document.head) return false; if (!document.querySelector('meta[name="user-data"]')) { const m = document.createElement("meta"); m.name = "user-data"; m.setAttribute("data-userid", String(me)); document.head.append(m); } return true; };
  if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  const tidy = () => {
    document.querySelectorAll(".foundation-web-dialog-overlay").forEach((e) => e.remove());
    document.querySelectorAll("[data-aria-hidden], body > [aria-hidden=true], body > [inert]").forEach((e) => { for (const a of ["data-aria-hidden", "aria-hidden", "inert"]) e.removeAttribute(a); });
    if (document.body?.style.pointerEvents === "none") document.body.style.pointerEvents = "";
  };
  new MutationObserver(tidy).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-aria-hidden", "aria-hidden", "inert", "style"] });
}, id);
/** Waits for a button of ours. When it does not come: what the card says, and whether something hides it from screen readers (then no role finds it). */
export const shows = async (page, at, card = "#rx-item", timeout = 30_000) => {
  try { await at.waitFor({ timeout }); }
  catch (e) {
    const hidden = await page.evaluate((s) => { const out = []; for (let x = document.querySelector(s); x; x = x.parentElement) if (x.matches("[aria-hidden=true],[inert]")) out.push(`${x.tagName}#${x.id}`); return out; }, card).catch(() => "page gone");
    console.log("   not there on", page.url(), "| hidden by", JSON.stringify(hidden), "| the card says:", await words(page, card).catch(() => "(no card)"));
    throw e;
  }
};
