// Creator dashboard (lazy ES module, built as content/creator-ui.js; imported by content/creator.ts only when opened).
// One dialog: a tab for the signed-in user and one per community they own (others on request, when their role may see
// money). Each tab loads only when first chosen: experiences (batched details, votes, icons), totals, and money
// (personal totals + DevEx value, or community funds / pending / revenue / transactions, hidden on 401/403).
// Read-only GETs to Roblox hosts only; 5-minute tab cache (creatorApi.ts). No polling, no timers left behind.
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { icon, logoMark } from "../shared/icons";
import { viewerId } from "../shared/session";
import { loadSettings } from "../shared/settingsCore";
import { currencyOk } from "../shared/robuxconv";
import {
  canSeeFinances, compact, day, full, gameUrl, gamesCsv, hubUrl, likeRatio, ratioText, sortGames, totals,
  type Game, type GroupRef, type SortKey,
} from "../shared/creator";
import { listUniverses, loadGames, membership, myGroups, type Owner } from "../shared/creatorApi";
import { groupFinanceView, personalFinanceView, type MoneyCfg } from "../shared/creatorFinance";

const ID = "rx-creator";
const OTHER_MAX = 25; // communities checked for money access when asked (one membership GET each)

const CSS = `
#${ID}{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:var(--rx-scrim);font:14px/1.4 var(--rx-font);color:var(--rx-text);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#${ID} *,#${ID} *::before,#${ID} *::after{box-sizing:border-box}
#${ID} .rx-cr-dlg{width:min(1120px,100%);max-height:100%;display:flex;flex-direction:column;background:var(--rx-surface-1);border:1px solid var(--rx-line);border-radius:var(--rx-r3);box-shadow:var(--rx-shadow-2);overflow:hidden;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#${ID} .rx-cr-head,#${ID} .rx-cr-tabs{flex:none}
#${ID} .rx-cr-head{display:flex;align-items:center;gap:12px;padding:16px 20px 0}
#${ID} .rx-cr-title{flex:1 1 auto;min-width:0}
#${ID} .rx-cr-title h2{margin:0;font-size:20px;line-height:1.2;font-weight:700;color:var(--rx-text-strong)}
#${ID} .rx-cr-title p{margin:2px 0 0;font-size:12px;color:var(--rx-text-muted)}
#${ID} .rx-cr-x{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:var(--rx-text);cursor:pointer;flex:none}
#${ID} .rx-cr-x:hover{background:var(--rx-hover)}
#${ID} .rx-cr-tabs{overflow-y:hidden;display:flex;gap:4px;align-items:flex-end;padding:12px 20px 0;border-bottom:1px solid var(--rx-line);overflow-x:auto;scrollbar-width:thin}
#${ID} .rx-cr-tab{flex:none;max-width:240px;border:0;background:transparent;color:var(--rx-text-muted);font:600 14px/1 var(--rx-font);padding:10px 12px 12px;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:var(--rx-r1) var(--rx-r1) 0 0}
#${ID} .rx-cr-tab:hover{color:var(--rx-text-strong);background:var(--rx-hover)}
#${ID} .rx-cr-tab[aria-selected=true]{color:var(--rx-text-strong);border-bottom-color:var(--rx-emph)}
#${ID} .rx-cr-more{flex:none;margin:0 0 6px 8px}
#${ID} .rx-cr-body{overflow:auto;padding:16px 20px 20px;flex:1 1 auto;min-height:200px}
#${ID} .rx-cr-pane[hidden]{display:none}
#${ID} h3{margin:0 0 10px;font-size:16px;font-weight:700;color:var(--rx-text-strong)}
#${ID} .rx-cr-sec+.rx-cr-sec{margin-top:24px;padding-top:16px;border-top:1px solid var(--rx-line)}
#${ID} .rx-cr-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:0 0 12px}
#${ID} .rx-cr-tile{background:var(--rx-surface-2);border:1px solid var(--rx-line);border-radius:var(--rx-r2);padding:10px 12px;min-width:0}
#${ID} .rx-cr-tile b{display:block;font-size:20px;line-height:1.25;color:var(--rx-text-strong);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .rx-cr-tile span{display:block;font-size:12px;color:var(--rx-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .rx-cr-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 8px}
#${ID} .rx-cr-bar .rx-cr-grow{flex:1 1 200px;min-width:0}
#${ID} input[type=search]{width:100%;font:inherit;padding:6px 10px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit}
#${ID} .rx-cr-btn{display:inline-flex;align-items:center;gap:6px;font:600 13px/1 var(--rx-font);padding:8px 12px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:var(--rx-text-strong);cursor:pointer;white-space:nowrap}
#${ID} .rx-cr-btn:hover{background:var(--rx-hover)}
#${ID} .rx-cr-btn:disabled{opacity:.5;cursor:default}
#${ID} .rx-cr-note{font-size:12px;color:var(--rx-text-muted);margin:0 0 8px}
#${ID} .rx-cr-msg{color:var(--rx-text-muted);padding:12px 0;text-align:center}
#${ID} .rx-cr-scroll{overflow-x:auto;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-0)}
#${ID} table{width:100%;border-collapse:collapse;font-size:13px}
#${ID} .rx-cr-games th{position:sticky;top:0;background:var(--rx-surface-0);text-align:left;padding:0;border-bottom:1px solid var(--rx-line);white-space:nowrap}
#${ID} .rx-cr-games th button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:4px;width:100%;padding:8px 10px;font-weight:600;color:var(--rx-text-muted);cursor:pointer}
#${ID} .rx-cr-games th.rx-n button{justify-content:flex-end}
#${ID} .rx-cr-games th button:hover,#${ID} .rx-cr-games th[aria-sort] button{color:var(--rx-text-strong)}
#${ID} .rx-cr-games th span.rx-cr-th{display:block;padding:8px 10px;font-weight:600;color:var(--rx-text-muted)}
#${ID} .rx-cr-games td{padding:8px 10px;border-bottom:1px solid var(--rx-line);vertical-align:middle;white-space:nowrap}
#${ID} .rx-cr-games tr:last-child td{border-bottom:0}
#${ID} .rx-cr-games tbody tr:hover{background:var(--rx-hover)}
#${ID} .rx-n{text-align:right;font-variant-numeric:tabular-nums}
#${ID} .rx-cr-game{display:flex;align-items:center;gap:10px;min-width:220px;max-width:340px}
#${ID} .rx-cr-game img,#${ID} .rx-cr-game .rx-cr-ph{width:36px;height:36px;border-radius:var(--rx-r1);flex:none;background:var(--rx-surface-3);object-fit:cover}
#${ID} .rx-cr-game a{color:var(--rx-text-strong);font-weight:600;text-decoration:none;overflow:hidden;text-overflow:ellipsis}
#${ID} .rx-cr-game a:hover{text-decoration:underline}
#${ID} .rx-cr-priv{font-size:12px;font-weight:600;color:var(--rx-text-muted);border:1px solid var(--rx-line);border-radius:var(--rx-pill);padding:0 6px;flex:none}
#${ID} .rx-cr-ratio{display:inline-flex;align-items:center;gap:8px;justify-content:flex-end}
#${ID} .rx-cr-meter{width:56px;height:6px;border-radius:3px;background:var(--rx-neg-soft);overflow:hidden;flex:none}
#${ID} .rx-cr-meter i{display:block;height:100%;background:var(--rx-pos);border-radius:3px}
#${ID} .rx-cr-hub{display:inline-flex;align-items:center;gap:4px;color:var(--rx-text-strong);text-decoration:none;font-weight:600}
#${ID} .rx-cr-hub:hover{text-decoration:underline}
#${ID} .rx-spin{display:inline-block;width:16px;height:16px;border:2px solid var(--rx-line-strong);border-top-color:var(--rx-text-strong);border-radius:50%;animation:rx-spin .8s linear infinite;vertical-align:-3px;margin-right:8px}
@media (max-width:640px){#${ID}{padding:8px}#${ID} .rx-cr-body{padding:12px}}
`;

const COLS: { key: SortKey | null; label: string; num?: boolean }[] = [
  { key: "name", label: "Experience" }, { key: "playing", label: "Playing", num: true }, { key: "visits", label: "Visits", num: true },
  { key: "favorites", label: "Favourites", num: true }, { key: "ratio", label: "Likes", num: true }, { key: "created", label: "Created" },
  { key: "updated", label: "Updated" }, { key: null, label: "" },
];

const loading = (t: string) => h("div", { class: "rx-cr-msg", role: "status" }, h("span", { class: "rx-spin", "aria-hidden": "true" }), t);
const tile = (label: string, value: string, title = "") => h("div", { class: "rx-cr-tile", title: title || null }, h("b", null, value), h("span", null, label));

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = h("a", { href: url, download: name, style: { display: "none" } });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function gameRow(g: Game): HTMLTableRowElement {
  const r = likeRatio(g.up, g.down);
  const href = gameUrl(g.placeId);
  return h("tr", { "data-universe": String(g.universeId) },
    h("td", null, h("div", { class: "rx-cr-game" },
      g.icon ? h("img", { src: g.icon, alt: "", loading: "lazy", width: 36, height: 36 }) : h("span", { class: "rx-cr-ph", "aria-hidden": "true" }),
      href ? h("a", { href, title: g.name }, g.name) : h("span", { title: g.name }, g.name),
      g.active === false ? h("span", { class: "rx-cr-priv", title: "Not public" }, "Private") : null)),
    h("td", { class: "rx-n", title: full(g.playing) }, compact(g.playing)),
    h("td", { class: "rx-n", title: full(g.visits) }, compact(g.visits)),
    h("td", { class: "rx-n", title: full(g.favorites) }, compact(g.favorites)),
    h("td", { class: "rx-n", title: `${full(g.up)} likes, ${full(g.down)} dislikes` },
      h("span", { class: "rx-cr-ratio" }, ratioText(r), h("span", { class: "rx-cr-meter", "aria-hidden": "true" }, h("i", { style: { width: `${Math.round((r ?? 0) * 100)}%` } })))),
    h("td", null, day(g.created)), h("td", null, day(g.updated)),
    h("td", null, h("a", { class: "rx-cr-hub", href: hubUrl(g.universeId), target: "_blank", rel: "noopener", title: "Open in Creator Hub" }, "Creator Hub", icon("external", 14))));
}

function gamesSection(owner: Owner, label: string): HTMLElement {
  const sec = h("section", { class: "rx-cr-sec", "aria-label": "Experiences" }, h("h3", null, "Experiences"), loading("Loading experiences…"));
  void (async () => {
    try {
      const { list, capped, publicOnly } = await listUniverses(owner);
      const games = await loadGames(list);
      let key: SortKey = "playing", dir: 1 | -1 = -1;
      const t = totals(games);
      const tiles = h("div", { class: "rx-cr-tiles" },
        tile("Experiences", `${games.length}${capped ? "+" : ""}`), tile("Playing now", compact(t.playing), full(t.playing)),
        tile("Total visits", compact(t.visits), full(t.visits)), tile("Favourites", compact(t.favorites), full(t.favorites)),
        tile("Like ratio", ratioText(t.ratio), `${full(t.up)} likes, ${full(t.down)} dislikes`));
      if (!games.length) { sec.replaceChildren(sec.firstChild!, tiles, h("div", { class: "rx-cr-msg" }, publicOnly ? "No public experiences." : "No experiences yet.")); return; }
      const search = h("input", { type: "search", placeholder: "Filter experiences", "aria-label": "Filter experiences" });
      const tbody = h("tbody");
      const head = h("tr");
      const visible = () => { const q = search.value.trim().toLowerCase(); return sortGames(q ? games.filter((g) => g.name.toLowerCase().includes(q)) : games, key, dir); };
      const paint = () => {
        const v = visible();
        tbody.replaceChildren(...(v.length ? v.map(gameRow) : [h("tr", null, h("td", { colspan: COLS.length, class: "rx-cr-msg" }, "No experience matches."))]));
        head.replaceChildren(...COLS.map((c) => h("th", { class: c.num ? "rx-n" : null, scope: "col", "aria-sort": c.key === key ? (dir === 1 ? "ascending" : "descending") : null }, c.key
          ? h("button", { type: "button",
            onclick: () => { if (key === c.key) dir = dir === 1 ? -1 : 1; else { key = c.key!; dir = c.key === "name" ? 1 : -1; } paint(); } },
            c.label, c.key === key ? icon(dir === 1 ? "chevron-up" : "chevron-down", 14) : null)
          : h("span", { class: "rx-cr-th" }, c.label))));
      };
      search.addEventListener("input", paint);
      const csv = h("button", { type: "button", class: "rx-cr-btn", onclick: () => download(`roxtra-experiences-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${day(Date.now())}.csv`, gamesCsv(visible())) }, "Download CSV");
      paint();
      const notes = [publicOnly ? "Public experiences only: Roblox did not list private ones for this account." : "", capped ? "The list is incomplete. Showing up to 200 experiences." : ""]
        .filter(Boolean).map((t) => h("p", { class: "rx-cr-note" }, t));
      sec.replaceChildren(sec.firstChild!, tiles, ...notes,
        h("div", { class: "rx-cr-bar" }, h("div", { class: "rx-cr-grow" }, search), csv),
        h("div", { class: "rx-cr-scroll" }, h("table", { class: "rx-cr-games" }, h("thead", null, head), tbody)));
    } catch {
      sec.replaceChildren(sec.firstChild!, h("div", { class: "rx-cr-msg" }, "Could not load experiences from Roblox. Try again in a minute."));
    }
  })();
  return sec;
}

function userPane(uid: number, money: MoneyCfg): HTMLElement {
  return h("div", { class: "rx-cr-pane", role: "tabpanel" }, gamesSection({ type: "user", id: uid }, "you"),
    h("section", { class: "rx-cr-sec", "aria-label": "Money" }, h("h3", null, "Money"), personalFinanceView(uid, money)));
}

function groupPane(g: GroupRef, money: MoneyCfg): HTMLElement {
  const moneySec = h("section", { class: "rx-cr-sec", "aria-label": "Community money" }, h("h3", null, "Community money"));
  moneySec.append(groupFinanceView(g.id, money, () => moneySec.remove()));
  return h("div", { class: "rx-cr-pane", role: "tabpanel" },
    h("p", { class: "rx-cr-note" }, `${full(g.members)} members`, g.owned ? " · Owner" : "",
      " · ", h("a", { class: "rx-cr-hub", href: `https://www.roblox.com/communities/${g.id}/-` }, "Community page")),
    gamesSection({ type: "group", id: g.id }, g.name), moneySec);
}

let open = false;
export async function openCreator(): Promise<void> {
  if (open || document.getElementById(ID)) return;
  open = true;
  injectStyle("roxtra-creator", CSS);
  const s = await loadSettings().catch(() => ({} as Record<string, unknown>));
  const money: MoneyCfg = { code: currencyOk(s["money.currency"]) ? (s["money.currency"] as string) : "USD" };
  const prevFocus = document.activeElement as HTMLElement | null;

  const tabs = h("div", { class: "rx-cr-tabs", role: "tablist", "aria-label": "Owner" });
  const body = h("div", { class: "rx-cr-body" });
  const panes = new Map<string, HTMLElement>();
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    closeAnimated(back, { remove: true, backdrop: true, done: () => { open = false; } });
    prevFocus?.focus?.();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  const x = h("button", { type: "button", class: "rx-cr-x", "aria-label": "Close", title: "Close", onclick: close }, icon("close", 20));
  const dlg = h("div", { class: "rx-cr-dlg", role: "dialog", "aria-modal": "true", "aria-labelledby": "rx-cr-h" },
    h("div", { class: "rx-cr-head" }, logoMark(28), h("div", { class: "rx-cr-title" }, h("h2", { id: "rx-cr-h" }, "Creator dashboard"),
      h("p", null, "Read-only. Data loads on demand and stays cached for 1 to 10 minutes by type. No automatic refresh.")), x),
    tabs, body);
  const back = h("div", { id: ID, onclick: (e: Event) => { if (e.target === back) close(); } }, dlg);
  document.body.append(back);
  document.addEventListener("keydown", onKey, true);
  x.focus();

  const uid = await viewerId();
  if (!uid) { body.replaceChildren(h("div", { class: "rx-cr-msg" }, "Log in to Roblox to see your creator dashboard.")); return; }

  const select = (key: string, make: () => HTMLElement) => {
    for (const b of tabs.querySelectorAll<HTMLElement>(".rx-cr-tab")) b.setAttribute("aria-selected", String(b.dataset.key === key));
    for (const [k, p] of panes) p.hidden = k !== key;
    if (!panes.has(key)) { const p = make(); panes.set(key, p); body.append(p); }
  };
  const addTab = (key: string, label: string, make: () => HTMLElement, before?: Element | null) => {
    if (tabs.querySelector(`[data-key="${key}"]`)) return;
    const b = h("button", { type: "button", class: "rx-cr-tab", role: "tab", "data-key": key, "aria-selected": "false", title: label, onclick: () => select(key, make) }, label);
    tabs.insertBefore(b, before ?? null);
  };
  addTab("me", "You", () => userPane(uid, money));
  select("me", () => userPane(uid, money));

  try {
    const groups = await myGroups(uid);
    for (const g of groups.filter((g) => g.owned)) addTab(`g${g.id}`, g.name, () => groupPane(g, money));
    const others = groups.filter((g) => !g.owned).slice(0, OTHER_MAX);
    if (others.length) {
      const more: HTMLButtonElement = h("button", { type: "button", class: "rx-cr-btn rx-cr-more", title: "Checks your role in up to 25 other communities (one request each)",
        onclick: async () => {
          more.disabled = true; more.textContent = "Checking…";
          let found = 0;
          for (const g of others) {
            if (!more.isConnected) return;
            const m = await membership(g.id).catch(() => null);
            if (canSeeFinances(m)) { found++; addTab(`g${g.id}`, g.name, () => groupPane(g, money), more); }
          }
          more.textContent = found ? `${found} more found` : "No other communities share money with you";
        } }, "Other communities");
      tabs.append(more);
    }
  } catch { /* communities unavailable: the user tab still works */ }
}
