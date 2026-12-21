// RoValra ports, top bar and age look (lazy module content/rvnav-ui.js, imported by bars.ts while one of these bar.* settings is set).
//   bar.friendsButton / bar.messagesButton - shortcuts with a count (one GET each, cached)
//   bar.privacy       - the Home quick-privacy card in a top-bar panel (acts on the account, default OFF, every change confirms)
//   bar.betaPrograms  - Roblox's test-pilot programs: list on click; join / leave only after a confirm (default OFF)
//   bar.groupFunds    - combined community funds; click for each community (amounts carry the streamer-mode class)
//   bar.ageTheme / bar.ageBadge(+Text) - Roblox's own age theme class on <body>, and the badge beside the logo
// Nothing is requested for a button until it is on screen; panels load on click.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/{friendsNav,messagesNav,privacyToggles,betaprograms,groupfunds}.js and sitewide/{kidsTheme,kidsThemeText}.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { icon, type IconName } from "../shared/icons";
import { rbx } from "../shared/api";
import { viewerId, freshViewerId, metaViewerId } from "../shared/session";
import { confirmDialog } from "../shared/confirm";
import { buildPrivacy } from "../shared/privacyPanel";
import { R, THEME_CLASSES, themeClass, badgeText, parseIds, ownedGroups, parseBetas, optedInto, type Beta } from "../shared/rvTrade";

const NAV = "#header ul.navbar-right.rbx-navbar-icon-group";
const CSS = `
li.rx-nv>button{position:relative;display:flex;align-items:center;gap:6px;height:28px;min-width:28px;margin:6px 2px;padding:0 4px;border:0;border-radius:var(--rx-r2);background:none;color:inherit;cursor:pointer;font:600 13px var(--rx-font)}
li.rx-nv>button:hover{background:var(--rx-hover)}
li.rx-nv .rx-nv-n{position:absolute;top:-4px;right:-4px;min-width:16px;padding:0 4px;box-sizing:border-box;border-radius:8px;background:var(--rx-primary);color:var(--rx-on-primary);font:700 10px/16px var(--rx-font);text-align:center}
li.rx-nv>button span{white-space:nowrap}
#rx-nv-panel{position:fixed;top:48px;z-index:100001;box-sizing:border-box;width:340px;max-width:calc(100vw - 16px);max-height:calc(100vh - 120px);overflow:auto;padding:12px;border-radius:var(--rx-r3);border:1px solid var(--rx-line);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:13px/1.45 var(--rx-font)}
#rx-nv-panel h3{margin:0 0 8px;font-size:15px;color:var(--rx-text-strong)}
#rx-nv-panel button.rx-hm-btn,#rx-nv-panel button.rx-nv-b{min-height:28px;cursor:pointer;border:1px solid var(--rx-line);border-radius:var(--rx-r1);background:var(--rx-surface-2);color:inherit;font:inherit;font-size:12px;padding:4px 10px}
#rx-nv-panel button[disabled]{opacity:.5;cursor:default}
#rx-nv-panel button.rx-hm-danger{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary)}
#rx-nv-panel .rx-hm-bar{display:flex;flex-wrap:wrap;gap:8px}
#rx-nv-panel .rx-hm-opts{display:flex;flex-direction:column;gap:4px;margin-top:8px}
#rx-nv-panel .rx-hm-opts button{text-align:left}
#rx-nv-panel .rx-hm-opts button.rx-cur{border-color:var(--rx-emph);font-weight:700}
#rx-nv-panel .rx-hm-confirm{margin-top:8px;padding:8px 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-emph)}
#rx-nv-panel .rx-hm-note{margin-top:6px;font-size:12px}
#rx-nv-panel .rx-bad{color:var(--rx-neg)}
#rx-nv-panel .rx-sec-head h2,#rx-nv-panel .rx-sec-head .rx-sec-mark,#rx-nv-panel .rx-sec-head .rx-sec-sp{display:none}
#rx-nv-panel .rx-sec-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#rx-nv-panel .rx-nv-row{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:6px 0;border-top:1px solid var(--rx-line)}
#rx-nv-panel .rx-nv-row small{display:block;color:var(--rx-text-muted)}
#rx-nv-panel a{color:var(--rx-link)}
html[data-rx-badge=hide] #age-badge-container{display:none!important}
`;
const TTL = 300_000;
let s: Settings;
const on = (k: string) => s[`bar.${k}`] === true;

// ── panel ────────────────────────────────────────────────────────────────────
let panelFor: Element | null = null;
function closePanel() { document.getElementById("rx-nv-panel")?.remove(); panelFor?.setAttribute("aria-expanded", "false"); panelFor = null; }
let hooked = false;
function openPanel(btn: Element, title: string, body: (box: HTMLElement) => void) {
  if (panelFor === btn) return closePanel();
  closePanel();
  panelFor = btn;
  btn.setAttribute("aria-expanded", "true");
  const box = h("div", { id: "rx-nv-panel", role: "dialog", "aria-label": title }, h("h3", null, title));
  document.body.append(box);
  const r = btn.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(r.right - 340, innerWidth - 348))}px`;
  body(box);
  if (hooked) return;
  hooked = true;
  document.addEventListener("mousedown", (e) => { const t = e.target as Element; if (panelFor && !t.closest("#rx-nv-panel,#rx-confirm-bg") && !panelFor.contains(t)) closePanel(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.getElementById("rx-confirm-bg")) closePanel(); });
}
const note = (text: string, bad = false) => h("div", { class: `rx-hm-note${bad ? " rx-bad" : ""}` }, text);

// ── buttons ──────────────────────────────────────────────────────────────────
const made = new Map<string, HTMLLIElement>();
function button(key: string, name: IconName, label: string, click: (b: HTMLButtonElement) => void): HTMLLIElement {
  const b = h("button", { type: "button", title: label, "aria-label": label, onclick: () => click(b) }, icon(name, 20));
  return h("li", { class: "navbar-icon-item rx-nv", "data-rx-nv": key }, b);
}
function count(li: HTMLLIElement, n: unknown) {
  const v = Number(n);
  if (v > 0) li.querySelector("button")!.append(h("span", { class: "rx-nv-n" }, v > 99 ? "99+" : String(v)));
}
const fill: Record<string, (li: HTMLLIElement) => void> = {
  friendsButton: (li) => void rbx<{ count?: number }>("https://friends.roblox.com/v1/user/friend-requests/count", { ttl: 60_000, retry429: false }).then((r) => count(li, r.count), () => {}),
  messagesButton: (li) => void rbx<{ count?: number }>("https://privatemessages.roblox.com/v1/messages/unread/count", { ttl: 60_000, retry429: false }).then((r) => count(li, r.count), () => {}),
  groupFunds: (li) => void loadFunds().then((f) => {
    if (f.length) li.querySelector("button")!.append(h("span", { class: "rx-gx-funds" }, R(f.reduce((n, g) => n + (g.funds ?? 0), 0))));
  }, () => {}),
};
const make: Record<string, () => HTMLLIElement> = {
  friendsButton: () => button("friendsButton", "friends", "Friend requests", () => { location.href = "/users/friends#!/friend-requests"; }),
  messagesButton: () => button("messagesButton", "post", "Messages", () => { location.href = "/my/messages/#!/inbox"; }),
  privacy: () => button("privacy", "lock", "Quick privacy", (b) => openPanel(b, "Quick privacy", (box) => box.append(buildPrivacy()))),
  betaPrograms: () => button("betaPrograms", "command", "Beta programs", (b) => openPanel(b, "Beta programs", (box) => void betas(box))),
  groupFunds: () => button("groupFunds", "groups", "Community funds", (b) => openPanel(b, "Community funds", (box) => void funds(box))),
};
let navObs: MutationObserver | null = null;
function place(ul: Element) {
  const after = ul.querySelector(":scope>.rbx-navbar-right-search");
  let prev: Element | null = after;
  for (const [, li] of made) {
    if (!li.isConnected) { if (prev) prev.after(li); else ul.prepend(li); }
    prev = li;
  }
}
async function buttons() {
  const want = Object.keys(make).filter(on);
  for (const [k, li] of made) if (!want.includes(k)) { li.remove(); made.delete(k); if (panelFor && li.contains(panelFor)) closePanel(); }
  if (!want.length || !metaViewerId()) return;
  const ul = await waitFor(NAV, 15_000);
  if (!ul) return;
  for (const k of want) if (!made.has(k) && on(k)) { const li = make[k](); made.set(k, li); fill[k]?.(li); }
  place(ul);
  navObs?.disconnect();
  navObs = watchList(document.querySelector("#header") ?? ul, () => { const u = document.querySelector(NAV); if (u) place(u); }, 150);
}

// ── beta programs ────────────────────────────────────────────────────────────
const PILOT = "https://apis.roblox.com/test-pilot-api/v1";
const SEEN = "roxtra.betaPrograms.seen";
async function betas(box: HTMLElement) {
  const wait = note("Loading…");
  box.append(wait);
  const viewer = await viewerId();
  const [list, opt] = await Promise.all([rbx<unknown>(`${PILOT}/beta-programs`, { private: true, ttl: TTL, retry429: false }).catch(() => null), rbx<unknown>(`${PILOT}/opt-in`, { private: true, fresh: true, retry429: false }).catch(() => null)]);
  if (!wait.isConnected) return;
  if (!viewer || !list || !opt) { wait.replaceWith(note("Roblox did not answer. Nothing was changed.", true)); return; }
  const programs = parseBetas(list), current = optedInto(opt);
  const old = ((await chrome.storage.local.get(SEEN))[SEEN] ?? []) as Beta[];
  const previous = old.filter((o) => !programs.some((p) => p.id === o.id));
  if (programs.length) void chrome.storage.local.set({ [SEEN]: [...programs, ...previous].slice(0, 40) });
  const status = note(programs.length ? "You can be in one program at a time." : "No beta programs are offered to you right now.");
  const set = async (p: Beta, leave: boolean) => {
    const ok = await confirmDialog({ title: `${leave ? "Leave" : "Join"} ${p.name}?`, body: leave ? "This changes your Roblox account: you stop getting this program's beta builds." : "This changes your Roblox account: your Roblox app gets this program's beta builds.", confirm: leave ? "Leave program" : "Join program" });
    if (!ok) return;
    if ((await freshViewerId()) !== viewer) { status.textContent = "The signed-in account changed. Nothing was changed."; return; }
    try {
      await rbx(`${PILOT}/opt-in`, { method: "POST", body: { programId: leave ? "" : p.id }, ttl: 0, retry429: false, expectedViewer: viewer });
      box.replaceChildren(h("h3", null, "Beta programs"), note(leave ? `You left ${p.name}.` : `You joined ${p.name}.`));
    } catch { status.textContent = "Roblox refused the change."; }
  };
  wait.replaceWith(status);
  for (const p of programs) {
    const mine = p.id === current;
    box.append(h("div", { class: "rx-nv-row", "data-program": p.id }, h("div", null, h("b", null, p.name), h("small", null, p.desc)),
      h("button", { type: "button", class: "rx-nv-b", onclick: (e: Event) => { if (e.isTrusted) void set(p, mine); } }, mine ? "Leave" : "Join")));
  }
  for (const p of previous) box.append(h("div", { class: "rx-nv-row", style: { opacity: ".55" } }, h("div", null, h("b", null, p.name), h("small", null, "No longer offered"))));
}

// ── community funds ──────────────────────────────────────────────────────────
type Fund = { id: number; name: string; funds: number | null; pending: number | null };
let fundsOnce: { key: string; p: Promise<Fund[]> } | null = null;
function loadFunds(): Promise<Fund[]> {
  const key = String(s["bar.groupFundsIds"] ?? "");
  if (fundsOnce?.key === key) return fundsOnce.p;
  const p = (async () => {
    const uid = await viewerId();
    if (!uid) return [];
    let groups: { id: number; name: string }[] = parseIds(key).map((id) => ({ id, name: "" }));
    if (!groups.length) groups = ownedGroups(await rbx<unknown>(`https://groups.roblox.com/v1/users/${uid}/groups/roles`, { ttl: TTL, retry429: false }));
    const out: Fund[] = [];
    for (const g of groups) { // one community at a time: the economy limit is tight
      const [name, money, rev] = await Promise.all([
        g.name ? g.name : rbx<{ name?: string }>(`https://groups.roblox.com/v1/groups/${g.id}`, { ttl: TTL, retry429: false }).then((r) => r.name ?? `Community ${g.id}`, () => `Community ${g.id}`),
        rbx<{ robux?: number }>(`https://economy.roblox.com/v1/groups/${g.id}/currency`, { ttl: TTL, retry429: false }).then((r) => r.robux ?? null, () => null),
        rbx<{ pendingRobux?: number }>(`https://apis.roblox.com/transaction-records/v1/groups/${g.id}/revenue/summary/day`, { ttl: TTL, retry429: false }).then((r) => r.pendingRobux ?? 0, () => null),
      ]);
      out.push({ id: g.id, name, funds: money, pending: rev });
    }
    return out;
  })();
  fundsOnce = { key, p };
  p.catch(() => { fundsOnce = null; });
  return p;
}
async function funds(box: HTMLElement) {
  const wait = note("Loading…");
  box.append(wait);
  const uid = await viewerId();
  const [list, own] = await Promise.all([loadFunds().catch(() => null), uid ? rbx<{ robux?: number }>(`https://economy.roblox.com/v1/users/${uid}/currency`, { private: true, ttl: 30_000, retry429: false }).catch(() => null) : null]);
  if (!wait.isConnected) return;
  if (!list?.length) { wait.replaceWith(note(list ? "No communities. Add community IDs in ROXTRA settings." : "Roblox did not answer.", !list)); return; }
  const total = list.reduce((n, g) => n + (g.funds ?? 0), 0);
  const money = (n: number) => h("span", { class: "rx-gx-funds" }, R(n));
  const row = (label: Node | string, value: Node | string) => h("div", { class: "rx-nv-row" }, h("div", null, label), value);
  wait.replaceWith(
    row(h("b", null, "All communities"), h("b", null, money(total))),
    ...(own?.robux !== undefined ? [row("Your Robux", money(own.robux)), row(h("b", null, "Together"), h("b", null, money(total + own.robux)))] : []),
    ...list.map((g) => row(h("div", null, h("a", { href: `/communities/${g.id}` }, g.name), g.pending ? h("small", null, "Pending ", money(g.pending)) : null), g.funds === null ? "not visible to you" : money(g.funds))));
}

// ── age theme and badge ──────────────────────────────────────────────────────
const BADGE = "#age-badge-container";
let badgeObs: MutationObserver | null = null;
const saved = new WeakMap<Element, string>();
function paintBadge() {
  const host = document.querySelector(BADGE);
  if (!host) return;
  const theme = String(s["bar.ageTheme"] ?? "");
  const text = s["bar.ageBadge"] === "text" ? badgeText(s["bar.ageBadgeText"]) : theme === "kids" ? "KIDS" : theme === "select" || theme === "startmode" ? "SELECT" : "";
  let el = host.querySelector<HTMLElement>(".rbx-age-badge");
  if (!text) {
    if (!el) return;
    if (el.dataset.rxOwn !== undefined) el.remove();
    else if (saved.has(el)) { el.textContent = saved.get(el)!; saved.delete(el); }
    return;
  }
  if (!el) host.append(el = h("span", { class: "rbx-age-badge items-center justify-center select-none height-400 padding-x-xsmall radius-small text-label-small margin-left-[6px] bg-[var(--color-content-emphasis)] content-[var(--color-surface-0)]", "data-rx-own": "" }));
  else if (el.dataset.rxOwn === undefined && !saved.has(el)) saved.set(el, el.textContent ?? "");
  if (el.textContent !== text) el.textContent = text;
}
let themed = false; // only take Roblox's theme classes off once we have put one on
async function age() {
  const cls = themeClass(s["bar.ageTheme"]);
  if (document.body && (cls || themed)) { document.body.classList.remove(...THEME_CLASSES); if (cls) document.body.classList.add(cls); themed = !!cls; }
  document.documentElement.dataset.rxBadge = String(s["bar.ageBadge"] ?? "");
  const host = await waitFor(BADGE, 8000);
  if (!host) return;
  paintBadge();
  badgeObs?.disconnect();
  if (s["bar.ageTheme"] || s["bar.ageBadge"] === "text") badgeObs = watchList(host, paintBadge, 100);
}

export function apply(next: Settings): void {
  s = next;
  injectStyle("rx-nv", CSS);
  void buttons();
  void age();
}
