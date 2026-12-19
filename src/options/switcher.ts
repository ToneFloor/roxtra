// The body of the "Switch Accounts" window on roblox.com. It is an EXTENSION page shown in an iframe by
// content/accountsLauncher.ts, so account operations never pass through roblox.com or a content script. The worker lets this
// page do only what the window needs (SWITCHER_OPS in background/accounts.ts). It tells its parent two things: its height, and "close".
import { h, injectStyle } from "../shared/dom";
import type { PublicAccount } from "../shared/accounts";

const WWW = "https://www.roblox.com";
const FONT = "https://cdn.foundation.roblox.com/current/fonts/builder-sans/BuilderSans-";
type Who = { userId: number; name: string; displayName: string };
type State = { enabled: boolean; accounts: PublicAccount[]; locked: boolean; unlocked: boolean; signedIn: boolean | null; current: Who | null };

document.body.className = new URLSearchParams(location.search).get("t") === "light" ? "light-theme" : "dark-theme";
// No color-scheme here: one that differs from the frame's makes the browser paint an opaque page behind the list.
injectStyle("rx-sw-style", `${[["Regular", 400], ["Medium", 500], ["Bold", 700]].map(([n, w]) => `@font-face{font-family:"Builder Sans";font-weight:${w};src:url(${FONT}${n}.woff2) format("woff2");font-display:swap}`).join("")}
body.dark-theme{--rx-text:#d5d7dd;--rx-text-strong:#f7f7f8;--rx-text-muted:#bcbec8;--rx-line:rgba(255,255,255,.12);--rx-hover:rgba(255,255,255,.08);--rx-primary:#f7f7f8;--rx-on-primary:#202227}
*{box-sizing:border-box}
html{scrollbar-color:#8a8d98 transparent}
html,body{margin:0;background:transparent}
body{font:400 16px/1.4 "Builder Sans",system-ui,sans-serif;color:var(--rx-text);overflow-x:hidden}
#root{outline:0;display:flow-root;padding:0 24px 24px}
p{margin:0 0 16px}
button,input{font:inherit;color:inherit}
button{cursor:pointer}
button:disabled{cursor:default}
:focus-visible{outline:2px solid var(--rx-text-strong);outline-offset:-2px}
ul{list-style:none;margin:0 0 16px;padding:0}
li+li{border-top:1px solid var(--rx-line)}
.row{display:flex;align-items:center;gap:12px;width:100%;min-height:72px;padding:12px 8px;border:0;border-radius:8px;background:none;text-align:left}
button.row:hover:enabled{background:var(--rx-hover)}
button.row:disabled:not([aria-busy]){opacity:.5}
.pic{flex:none;width:48px;height:48px;border-radius:50%;background:var(--rx-hover);object-fit:cover}
.who{flex:1;min-width:0}
.who *{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.who b{font-weight:700;color:var(--rx-text-strong)}
.who span{font-size:14px;color:var(--rx-text-muted)}
.row svg{flex:none;width:24px;height:24px;fill:var(--rx-text-strong)}
.btn{display:block;width:100%;min-height:40px;padding:8px 16px;border:0;border-radius:8px;background:var(--rx-hover);color:var(--rx-text-strong);font-weight:700}
.btn+.btn{margin-top:8px}
.btn:hover:enabled{opacity:.85}
.btn:disabled{opacity:.5}
.pri{background:var(--rx-primary);color:var(--rx-on-primary)}
.small{width:auto;min-height:36px;flex:none}
.link{display:block;margin:12px auto 0;min-height:32px;padding:4px 8px;border:0;border-radius:8px;background:none;color:var(--rx-text);text-decoration:underline;text-underline-offset:3px}
.link:hover{color:var(--rx-text-strong)}
label{display:block;margin-bottom:8px;font-weight:700;color:var(--rx-text-strong)}
input{display:block;width:100%;height:40px;margin-bottom:12px;padding:0 12px;border:1px solid var(--rx-text-muted);border-radius:8px;background:transparent}
@media(max-width:359px){
  #root{padding:0 16px 16px}
  .row{padding-inline:0;gap:8px}
  .row[aria-current]{display:grid;grid-template-columns:48px 1fr 24px}
  #save{grid-column:2/-1;grid-row:2;width:100%}
  .who span{white-space:normal;overflow-wrap:anywhere}
}
.err{margin:0 0 16px;color:var(--rx-neg)}
`);

const root = document.getElementById("root")!;
const post = (m: object) => parent.postMessage({ rxAcct: 1, ...m }, WWW);
const close = () => post({ close: true });
new ResizeObserver(() => post({ h: Math.ceil(root.getBoundingClientRect().height) })).observe(root);
addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

// The window (content/accountsWindow.ts) hands this frame a per-window secret by postMessage when it loads; the worker answers only
// requests that carry it, so a switcher.html that a roblox.com script frames by itself gets nothing. The first one counts.
let token = "";
const gotToken = new Promise<void>((res) => {
  addEventListener("message", (e) => {
    if (token || e.source !== parent || e.origin !== WWW || e.data?.rxAcct !== 1 || typeof e.data.token !== "string" || !/^[0-9a-f]{32}$/.test(e.data.token)) return;
    token = e.data.token; res();
  });
  setTimeout(res, 5000); // none came: ask anyway, and the worker's refusal says to reopen the window
});

/** The window is a frame directly under a www.roblox.com page. Nested inside some other frame it is not ROXTRA's window: ask nothing. */
const placed = () => parent !== window && parent === top && (location.ancestorOrigins?.length ?? 1) === 1 && (location.ancestorOrigins?.[0] ?? WWW) === WWW;

async function call<T>(op: string, extra: object = {}): Promise<T> {
  if (!placed()) throw Object.assign(new Error("Not allowed."), { code: "sender" });
  await gotToken;
  const r = await chrome.runtime.sendMessage({ type: "rx-acct", op, ...extra, token });
  if (!r?.ok) throw Object.assign(new Error(r?.error ?? "ROXTRA did not answer. Reload the page and try again."), { code: r?.code, current: r?.current });
  return r as T;
}

let st: State;
const label = (w: Who) => w.displayName || w.name;
const error = (text: string) => h("p", { class: "err", role: "alert" }, text);
const manage = (cls = "link", text = "Manage accounts") => h("button", { class: cls, type: "button", id: "manage", onclick: () => { void chrome.runtime.sendMessage({ type: "rx-acct-open" }); close(); } }, text);

const home = () => (root.querySelector("input") ?? root).focus(); // never a button: a held Enter must not switch accounts
// the browser can hand this frame the focus after the list is drawn, and drops ours when it does
addEventListener("focus", () => { if (document.activeElement === document.body) home(); });

function show(...kids: (Node | null)[]) {
  root.replaceChildren(...kids.filter((k) => k != null));
  home();
}

/** The worker does not know this window (no real click opened it): show nothing about the accounts, at a height that says nothing. */
const refused = (e: unknown) => (e as { code?: string }).code === "sender" && (show(error("Close this window and open it again from the gear menu.")), true);

function offerRefresh(message: string) {
  show(error(message), h("button", { class: "btn pri", type: "button", onclick: (e: Event) => void run(e.currentTarget as HTMLElement, load) }, "Refresh accounts"), manage());
}

function failed(e: unknown, loading = false) {
  if (refused(e)) return;
  const { code, message } = e as Error & { code?: string };
  if (code === "changed") return offerRefresh("The browser login changed. Refresh to see who's signed in.");
  if (code === "restore") return show(error("Recovery is unfinished. Open Manage accounts to review the backup."), manage("btn pri"));
  // the saved login is dead or blocked: a real sign-in is the only way in (Roblox shows a ban notice right after it)
  if (code === "expired" || code === "moderated") return show(error(message),
    h("button", { class: "btn pri", type: "button", onclick: (e: Event) => void run(e.currentTarget as HTMLElement, () => call("addAnother")) }, "Sign in to that account"),
    h("button", { class: "link", type: "button", onclick: (e: Event) => void run(e.currentTarget as HTMLElement, load) }, "Back to accounts"));
  if (code === "locked" || code === "off") {
    if (!st) return show(error(message), manage());
    if (code === "locked") st.unlocked = false;
    else st.enabled = false;
  } else if (loading || st.unlocked) return offerRefresh(message || "Couldn't verify who's signed in.");
  draw(message);
}

/** Runs one action with every control disabled. A switch or a sign-in reloads the page, so only a failure (or `then`) redraws. */
async function run(btn: HTMLElement | null, fn: () => Promise<unknown>, then?: () => unknown) {
  btn?.setAttribute("aria-busy", "true");
  for (const b of root.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button,input")) b.disabled = true;
  try { await fn(); await then?.(); } catch (e) { failed(e); }
}

function check(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
  p.setAttribute("d", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.9 7.7-5.6 6a1 1 0 0 1-1.4 0l-2.8-2.8 1.4-1.4 2.1 2 4.9-5.2 1.4 1.4Z");
  svg.append(p);
  return svg;
}
const face = (w: Who, avatar?: string) => [avatar ? h("img", { class: "pic", src: avatar, alt: "" }) : h("span", { class: "pic" }), h("span", { class: "who" }, h("b", null, label(w)), h("span", null, "@" + w.name))];

/** The worker checks who is signed in right now. "unsaved" = not who this list shows any more, so ask about that account. */
const switchTo = (btn: HTMLElement | null, a: PublicAccount, how: "save" | "force" | "" = "") => run(btn, async () => {
  if (how === "save") await call("saveCurrent", { from: st.current?.userId });
  try { await call("switch", { id: a.id, force: how === "force", from: st.current?.userId ?? null }); } catch (e) {
    const { code, current } = e as { code?: string; current?: Who | null };
    if (code !== "unsaved") throw e;
    st.current = current ?? null; askSave(st.current, a);
  }
});

/** The signed-in account is not saved: leaving it can lose it, so ask first (same question as the Accounts page). */
function askSave(cur: Who | null, a: PublicAccount) {
  show(
    h("p", null, cur ? `${label(cur)} (@${cur.name}) is not saved. Save it before switching to @${a.name} or you may need to sign in again.`
      : `ROXTRA could not tell which account is signed in. If you switch to @${a.name}, you may need to sign in again to return.`),
    cur && h("button", { class: "btn pri", type: "button", onclick: (e: Event) => void switchTo(e.currentTarget as HTMLElement, a, "save") }, "Save and switch"),
    h("button", { class: "btn", type: "button", onclick: (e: Event) => void switchTo(e.currentTarget as HTMLElement, a, "force") }, "Switch without saving"),
    h("button", { class: "link", type: "button", onclick: () => draw() }, "Back"));
}

function draw(err = "") {
  const bad = err ? error(err) : null;
  if (!st.enabled) return show(bad, h("p", null, "The account switcher is turned off in ROXTRA settings."));
  if (!st.locked) return show(bad, h("p", null, "Choose a passphrase first. ROXTRA uses it to encrypt the accounts you save on this computer."), manage("btn pri", "Set a passphrase"));
  if (!st.unlocked) {
    const pass = h("input", { id: "pass", type: "password", autocomplete: "current-password", required: true });
    return show(h("form", { onsubmit: (e: Event) => { e.preventDefault(); const v = pass.value; void run(null, () => call("unlock", { pass: v }), load); } },
      h("label", { for: "pass" }, "Passphrase"), pass, bad, h("button", { class: "btn pri", type: "submit" }, "Unlock")), manage());
  }
  const cur = st.current, saved = cur && st.accounts.find((a) => a.userId === cur.userId);
  const warn = !cur && st.signedIn !== false
    ? h("p", { class: "err", role: "alert" }, "Couldn't verify who's signed in. ", h("button", { class: "link", type: "button", onclick: (e: Event) => void run(e.currentTarget as HTMLElement, load) }, "Refresh"))
    : null;
  const now = cur && h("li", null, h("div", { class: "row", "aria-current": "true" }, face(cur, saved?.avatar),
    saved ? null : h("button", { class: "btn small", type: "button", id: "save", "aria-label": `Save ${label(cur)}`, onclick: (e: Event) => void run(e.currentTarget as HTMLElement, () => call("saveCurrent", { from: cur.userId }), load) }, "Save"),
    h("span", { role: "img", "aria-label": "Signed in now", style: "display:flex" }, check())));
  const rest = st.accounts.filter((a) => a !== saved).map((a) => h("li", null,
    h("button", { class: "row", type: "button", "data-user": a.userId, "aria-label": `Switch to ${label(a)}, @${a.name}`, onclick: (e: Event) => { if (cur && !saved) askSave(cur, a); else void switchTo(e.currentTarget as HTMLElement, a); } }, face(a, a.avatar))));
  show(bad, warn, now || rest.length ? h("ul", null, now, rest) : h("p", null, "No accounts saved yet."),
    h("button", { class: "btn", type: "button", id: "add", onclick: (e: Event) => void run(e.currentTarget as HTMLElement, () => call("addAnother")) }, "Add an account"), manage());
}

async function load() {
  try { st = await call<State>("state"); draw(); } catch (e) { failed(e, true); }
}
void load();
