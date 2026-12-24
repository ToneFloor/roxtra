// A made-up signed-in Roblox page for the look area's browser checks. Markup as read on the live site 2026-12-19, names invented.
import assert from "node:assert/strict";

const item = (href, name) => `<li><a href="${href}"><div role="presentation"></div><span class="icon"></span><span>${name}</span></a></li>`;
const MENU = `<div role="menu"><a role="menuitem" href="/my/account"><span>Settings</span></a><a role="menuitem" href="/logout"><span>Log out</span></a></div>`;
/** Like Roblox: the menu is drawn when it opens and thrown away when it closes. */
export const GEAR = `<li id="navbar-settings"><button aria-controls="gear" data-state="closed" style="width:40px;height:40px">Gear</button><div id="gear"></div></li>
<script>document.querySelector("#navbar-settings button").addEventListener("click", (e) => { const b = e.currentTarget, open = b.dataset.state !== "open"; b.dataset.state = open ? "open" : "closed"; document.getElementById("gear").innerHTML = open ? ${JSON.stringify(MENU).replace(/</g, "\\u003c")} : ""; });</script>`;
/** `bare`: the frame of Messages and Avatar, read on 2026-12-24: no box around the menu, and no `rbx-body`. */
export const sitePage = ({ content = "", mode = "dark", signedIn = true, css = "", bare = false } = {}) => `<!doctype html><html><head><title>mock</title>${signedIn ? `<meta name="user-data" data-userid="1" data-name="me">` : ""}
<style>body{margin:0;--color-surface-0:#121215;background:#121215;color:#eee}ul{list-style:none;margin:0;padding:0}#header{position:fixed;inset:0 0 auto 0;height:44px;display:flex;gap:16px;background:#191a1f}#header ul{display:flex;gap:16px}
#left-navigation-container{position:fixed;top:44px;left:0;width:289px;height:700px}#left-navigation-container nav>ul{display:flex;flex-direction:column}#left-navigation-container li{height:40px}.content{margin:60px 0 0 300px;min-height:1200px}${bare ? ":root{--left-nav-reserved-width:0px}.logged-in{--left-nav-reserved-width:289px}.left-nav-offset{margin-left:var(--left-nav-reserved-width)}.left-nav{position:fixed;top:40px;left:0;width:289px;height:calc(100vh - 40px)}.left-nav nav>ul{display:flex;flex-direction:column}.left-nav li{height:40px}.content{margin-left:0}" : ""}${css}</style></head>
<body class="${bare ? "logged-in nav-slots" : "rbx-body"} ${mode}-theme"><div id="header" class="rbx-header"><div class="rbx-nav-collapse"><button class="menu-button" style="width:40px;height:40px">Menu</button></div>
<ul class="nav rbx-navbar"><li><a href="/charts">Charts</a></li><li><a href="/catalog">Marketplace</a></li><li><a href="/create">Create</a></li></ul>
<ul><li id="navbar-robux"><span id="nav-robux-amount">1,234</span></li><li class="age-bracket-label"><span class="age-bracket-label-username">me</span></li>${GEAR}</ul></div>
${bare ? "<main>" : '<div id="left-navigation-container">'}<div class="left-nav"><div><div><nav><ul>${item("/users/profile", "").replace("</a>", "<div><span>me</span></div></a>")}${item("/home", "Home")}${item("/users/friends", "Friends")}${item("/my/avatar", "Avatar")}${item("/trades", "Trade")}${item("/plus", "Plus")}</ul></nav></div></div></div>${bare ? '<div id="container-main" class="left-nav-offset">' : "</div>"}
<div class="content">${content}</div>${bare ? "</div></main>" : ""}</body></html>`;

export async function until(read, want, what, ms = 6000) {
  let last;
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 40))) {
    try { last = await read(); if (want instanceof RegExp ? want.test(last) : typeof want === "function" ? want(last) : JSON.stringify(last) === JSON.stringify(want)) return last; } catch (e) { last = e; }
    if (Date.now() > end) assert.fail(`${what}: got ${last instanceof Error ? last.message : JSON.stringify(last)}, wanted ${want}`);
  }
}
/** Read until it is right, and give back what was read last, right or not: for a check that prints what it saw. */
export async function soon(read, ok = Boolean, ms = 5000) {
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 50))) { const v = await read(); if (ok(v) || Date.now() > end) return v; }
}
/** One part of a long script. When it breaks off, that is one failed check with its reason, and the next part still runs. No single step waits half a minute. */
export const parts = (check, ctx) => {
  ctx.setDefaultTimeout(10000); ctx.setDefaultNavigationTimeout(30000);
  return async (name, run) => { try { await run(); } catch (e) { check(`${name}: broke off`, false, String(e?.stack ?? e).split("\n").filter((l) => l.trim()).slice(0, 14).join("\n      ")); } };
};
/** The colour a person sees: a see-through one laid over what is behind it. Roblox's greys are see-through blues. */
export function overColour(c, behind) {
  const n = (x) => (x.match(/[\d.]+/g) ?? []).map(Number), [r, g, b, a = 1] = n(c), under = n(behind);
  return `rgb(${[r, g, b].map((v, i) => Math.round(v * a + under[i] * (1 - a))).join(", ")})`;
}
/** Wait until it is fully there. The kit takes no press or typing on something still fading in, and a script is faster than any hand. */
export const settled = (loc) => until(() => loc.evaluate((el) => { let o = 1; for (let e = el; e; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) o *= Number(getComputedStyle(e).opacity); return o; }), (o) => o > 0.99, "faded in");
export const press = async (loc, o) => { await loc.waitFor(); await settled(loc); await loc.click(o); };
/** A fresh install opens the settings page in its own tab, in front of ours. A covered tab draws nothing, so close it. */
export async function closeWelcome(ctx, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    const tab = ctx.pages().find((p) => /^chrome-extension:.*options\.html/.test(p.url()));
    if (tab) return void await tab.close();
  }
}
/** Gives every page `rxDeep`, for evaluate(): `all(root)` every element, also inside open roots; `up(el)` the parent, through a root to its host;
 *  `text(root)` what is written there, one line per element; `css()` the text of every style element that is ours. */
export const deepPages = (ctx) => ctx.addInitScript(() => {
  const all = (root = document) => [...(root.shadowRoot ? all(root.shadowRoot) : []), ...[...root.querySelectorAll("*")].flatMap((e) => e.shadowRoot ? [e, ...all(e.shadowRoot)] : [e])];
  globalThis.rxDeep = {
    all, up: (e) => e.assignedSlot ?? e.parentElement ?? e.getRootNode().host ?? null,
    text: (root) => (root ? all(root) : []).filter((e) => !e.matches("style,script")).map((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("").trim()).filter(Boolean).join("\n"),
    css: () => [...document.querySelectorAll('style[id^="roxtra-"],style[id^="rx-"],style[data-rx]')].map((e) => `${e.id || e.dataset.rx}:${e.textContent}`).join("\n"),
  };
});
/** Runs every check, says which failed, and closes the browser. */
export async function checks(close, list) {
  let bad = 0;
  try { for (const [name, run] of Object.entries(list)) try { await run(); console.log(`PASS  ${name}`); } catch (e) { bad++; console.log(`FAIL  ${name}\n      ${String(e.message).split("\n").slice(0, 6).join("\n      ")}`); } } finally { await close(); }
  console.log(`${Object.keys(list).length - bad}/${Object.keys(list).length} passed`);
  process.exitCode = bad ? 1 : 0;
}
/** One stored key, from the worker. */
export const stored = (b, key) => b.worker.evaluate((k) => chrome.storage.local.get(k).then((g) => g[k]), key);
export const store = (b, o) => b.worker.evaluate((x) => chrome.storage.local.set(x), o);
export const style = (loc, name) => loc.evaluate((e, n) => getComputedStyle(e).getPropertyValue(n), name);
export const no = "no request may leave";
