// For this area's browser checks: a throwaway Chromium with the --test build, a real cookie jar holding made-up logins, and a Roblox that answers by
// looking at the login in the jar at that moment. Nothing leaves the machine: an address not listed here fails and is listed in `leaks`.
import path from "node:path";
import { openBrowser } from "../browser.mjs";

const PRE = "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_";
/** Made-up logins. dead: Roblox knows nobody by it. */
export const LOGIN = Object.fromEntries(["alice", "bob", "carol", "dead", "else"].map((n) => [n, PRE + (n.toUpperCase() + "x0123456789ABCDEF").repeat(12)]));
export const MARKS = Object.fromEntries(Object.keys(LOGIN).map((n) => [n, n.toUpperCase() + "x0123"])); // a piece to search for in places where no login belongs
const PEOPLE = { alice: { id: 101, name: "alice_a", displayName: "Alice" }, bob: { id: 102, name: "bobby_b", displayName: "Bob" }, carol: { id: 103, name: "carol_c", displayName: "Carol" }, else: { id: 107, name: "someone_else", displayName: "Someone Else" } };
export const PASS = "correct horse 1";
const NAME = ".ROBLOSECURITY";

// Roblox's gear menu as Radix draws it: Enter, Space and a press that slides onto an item become a click() of its own. `native` counts how often
// Roblox's own switcher would have opened.
const GEAR = `(() => { window.native = 0; const btn = document.querySelector("#navbar-settings button"); let wrap = null, down = null;
  const close = () => { wrap?.remove(); wrap = null; btn.setAttribute("data-state", "closed"); setTimeout(() => btn.focus()); };
  const open = () => { wrap = document.createElement("div"); wrap.setAttribute("data-radix-popper-content-wrapper", ""); wrap.style.cssText = "position:fixed;top:52px;right:16px;z-index:50;background:#232527;padding:8px";
    const item = (id, t) => '<button role="menuitem" tabindex="-1" id="' + id + '" style="display:block;width:180px;padding:10px"><span>' + t + "</span></button>";
    wrap.innerHTML = '<div id="radix-1" role="dialog" aria-label="Settings" data-state="open"><div role="menu"><div role="group"><a role="menuitem" href="https://www.roblox.com/my/account" style="display:block;padding:10px"><span>Settings</span></a>' + item("sw", "Switch Accounts") + item("out", "Logout") + "</div></div></div>";
    for (const it of wrap.querySelectorAll("button")) {
      it.addEventListener("pointerdown", () => { down = it; }); it.addEventListener("pointerup", () => { if (down !== it) it.click(); });
      it.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); it.click(); } });
      it.addEventListener("click", () => { if (it.id === "sw") window.native++; close(); });
    }
    document.body.append(wrap); btn.setAttribute("data-state", "open"); };
  btn.addEventListener("click", () => (wrap ? close() : open())); })();`;

export async function openAccounts(settings = {}) {
  const b = await openBrowser({ settings, ext: path.resolve(process.env.RX_OUT ?? "dist-test", "chrome") });
  const { ctx, worker } = b, roblox = { silent: false, asked: 0, loads: 0 };
  const jar = async () => { const v = (await ctx.cookies("https://www.roblox.com")).find((c) => c.name === NAME)?.value; return v ? Object.keys(LOGIN).find((n) => LOGIN[n] === v) ?? "?" : null; };
  const signIn = async (n) => { await ctx.clearCookies(); if (n) await ctx.addCookies([{ name: NAME, value: LOGIN[n], domain: ".roblox.com", path: "/", secure: true, httpOnly: true, sameSite: "None" }]); };
  await ctx.route(/^https?:/, async (r) => {
    const q = r.request(), u = new URL(q.url()), json = (body, status = 200) => r.fulfill({ status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (u.host === "users.roblox.com" && u.pathname === "/v1/users/authenticated") {
      roblox.asked++;
      const p = roblox.silent ? null : PEOPLE[await jar()];
      return roblox.silent ? json({}, 503) : p ? json(p) : json({ errors: [{ code: 0 }] }, 401);
    }
    if (u.host === "thumbnails.roblox.com") return json({ data: [{ targetId: Number(u.searchParams.get("userIds")), state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/150/150/AvatarHeadshot/Png" }] });
    if (u.host === "tr.rbxcdn.com") return r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#5b7fa6"/><circle cx="5" cy="4" r="2.2" fill="#fff"/></svg>' });
    if (u.host === "www.roblox.com" && q.resourceType() === "document") {
      roblox.loads++;
      const p = PEOPLE[await jar()];
      return r.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><title>mock</title>${p ? `<meta name="user-data" data-userid="${p.id}" data-name="${p.name}">` : ""}</head><body class="rbx-body dark-theme" style="background:#121215;color:#ddd">
<div id="header" class="rbx-header" style="display:flex;justify-content:flex-end;height:48px"><ul class="rbx-navbar-right" style="list-style:none;margin:0"><li id="navbar-settings"><button aria-label="Settings" aria-haspopup="true" aria-controls="radix-1" data-state="closed" style="width:36px;height:36px">*</button></li></ul></div>
<h1 id="me">${p ? "signed in as " + p.name : "signed out"}</h1><script>${GEAR}</script></body></html>` });
    }
    if (!u.pathname.startsWith("/search-landing-page-api/")) b.leaks.push(`${q.method()} ${u.host}${u.pathname}`); // Home asks that one at its start
    return r.abort();
  });
  const id = new URL(worker.url()).host, get = (area, key) => worker.evaluate(async ([a, k]) => (await chrome.storage[a].get(k)) ?? {}, [area, key]);
  return { ...b, roblox, jar, signIn, url: (p) => `chrome-extension://${id}/options/${p}`,
    vault: async () => (await get("local", "rx.accounts"))["rx.accounts"] ?? null,
    /** Everything stored, as text: to look for a login where none belongs. */
    everything: async () => JSON.stringify([await get("local", null), await get("session", null)]),
    /** One of our own extension pages, with its script errors in `errors`. In front: a tab behind another draws no frames, so nothing moves in it. */
    async own(p) { const page = await ctx.newPage(); page.on("pageerror", (e) => b.errors.push(String(e))); await page.goto(this.url(p)); await page.waitForTimeout(300); await page.bringToFront(); return page; },
    async site(at = "/home") { const page = await ctx.newPage(); page.on("pageerror", (e) => b.errors.push(String(e))); await page.goto("https://www.roblox.com" + at); return page; } };
}
export const until = async (what, test, ms = 20_000) => { for (const end = Date.now() + ms; ;) { if (await test()) return; if (Date.now() > end) throw new Error("never happened: " + what); await new Promise((r) => setTimeout(r, 50)); } };
/** Waits until a control is fully faded in and stays. The kit takes no press and no Enter before it is at least half there: a person can't be that
 *  fast, a script can, and on a busy computer it nearly always is. */
export async function solid(where) {
  await until("the control is fully there: " + where, () => where.evaluate((e) => {
    let o = 1;
    for (let x = e; x; x = x.parentElement ?? x.getRootNode().host) { if (x.hasAttribute("data-rx-leaving")) return false; o *= Number(getComputedStyle(x).opacity); if (x.matches(":modal,:popover-open")) break; }
    return o > 0.95;
  }).catch(() => false));
  return where;
}
export const press = async (where) => (await solid(where)).click();
export const enter = async (where) => (await solid(where)).press("Enter");
/** The kit's confirm, in a page or in our frame: type its word if it has one, wait until its button wakes up, press. On a busy computer
 *  the kit may ignore a press (the page stood still just then) and wants another one. */
export async function agree(where, button, word) { const win = where.locator("dialog[open]").last(); if (word) { await win.locator(".k-word").click(); await win.locator(".k-word").pressSequentially(word); } 
  const el = await win.elementHandle(), ok = win.getByRole("button", { name: button }), gone = () => el.evaluate((e) => !e.isConnected).catch(() => true); // the frame may be gone with it
  for (let i = 0; i < 8; i++) { await (i ? ok.click({ timeout: 3000 }).catch(() => {}) : ok.click()); for (let n = 0; n < 20; n++) { if (await gone()) return; await new Promise((r) => setTimeout(r, 75)); } } }
/** For evaluate(): the texts and pictures of names that are NOT blurred, in a page or frame of ours. Empty while Streamer mode is on. */
export const readable = (names) => {
  const out = [], blurred = (e) => { for (let x = e; x; x = x.parentElement ?? x.getRootNode().host) if (getComputedStyle(x).filter.includes("blur")) return true; return false; };
  const go = (root) => { for (const e of root.querySelectorAll("*")) {
    if (e.shadowRoot) go(e.shadowRoot);
    if (e.matches("style,script") || !e.checkVisibility()) continue;
    const text = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("");
    if ((e.tagName === "IMG" || names.some((n) => text.includes(n))) && !blurred(e)) out.push(e.tagName + " " + text);
  } };
  go(document); return out;
};
export const NAMES = Object.values(PEOPLE).flatMap((p) => [p.name, p.displayName]);
/** Asks the worker directly from inside a page or frame, like a stranger's code there would. The answer is what worker/ops.ts said. */
export const ask = (where, op, input = {}) => where.evaluate(async (data) => (await chrome.runtime.sendMessage({ type: "rx-acct", data }))?.value, { op, ...input });
