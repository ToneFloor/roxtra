// What the old item page scripts in test/ share on the real extension: a page, an answer for all of Roblox, and a way to hold an answer back.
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

/** The extension at one window size, with the settings and saved data of one part of a script. Starts from nothing every time. */
export async function browser(viewport) {
  const b = await openBrowser({ viewport }), errors = [];
  b.ctx.on("weberror", (e) => errors.push(String(e.error()?.stack ?? e.error())));
  b.ctx.setDefaultTimeout(10_000);
  const fresh = (settings = {}, data = {}) => b.worker.evaluate(async ([s, d]) => { await chrome.storage.local.clear(); await chrome.storage.local.set({ "roxtra.settings": s, ...d }); }, [settings, data]);
  return { ...b, errors, fresh, stored: (key) => b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key) };
}
