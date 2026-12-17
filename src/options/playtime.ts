// Playtime page: yearly heatmap, top games, totals, recent sessions, export and delete. Local data only.
// Playtime is stored per Roblox account: the bar at the top says whose data this is and lets you look at another account's.
// Network use: public, logged-out lookups of game names and icons, and (for the account bar) who is signed in plus public
// names of the other accounts that have data on this computer.
import { storageKeys } from "../shared/accounts";
import { namesFor, signedInUser, usersWithData, viewerBar, type Who } from "../shared/userPicker";
import { nameLabel, scopedKey, type PersonName } from "../shared/userScope";
import { h, injectStyle } from "../shared/dom";
import { emptyArt } from "../shared/icons";
import { loadSettings, saveSettings } from "../shared/settingsCore";
import {
  K_GAMES, K_META, K_NAMES, K_PREFIX, K_RECENT, OTHER, UNKNOWN, buildGrid, dayKey, dayTotals, formatDuration, mergeMonths,
  migratePlaytime, playedDays, playtimeKeys, playtimeKeysOfUser, topGames, totalInWindow, type DayMap, type GameInfo, type Meta, type Session,
} from "../shared/playtime";

type Name = { n: string; rp: number };
type Data = { days: DayMap; recent: Session[]; games: Record<string, GameInfo>; meta: Meta; names: Record<string, Name>; track: boolean };

const root = document.getElementById("root")!;
const toastEl = document.getElementById("toast")!;
let toastT = 0;
const toast = (m: string) => { toastEl.textContent = m; toastEl.classList.add("on"); clearTimeout(toastT); toastT = window.setTimeout(() => toastEl.classList.remove("on"), 1600); };

let data: Data = { days: {}, recent: [], games: {}, meta: {}, names: {}, track: false };
let me: Who | null = null;            // the account signed in to Roblox in this browser (null = logged out)
let viewing: number | null = null;    // whose data the page shows
let pickedByUser = false;             // the user chose an account: stop following the signed-in one
let users: number[] = [];
let people: Record<string, PersonName> = {};
let range = 30;
const icons = new Map<string, string>(); // universeId -> url (memory only)
const tried = new Set<string>();         // ids already looked up this page load (no retry loops)

injectStyle("rx-pt-style", `
.pt-sec{background:var(--card);border:1px solid var(--line);border-radius:14px;margin-top:16px;padding:16px 18px}
.pt-sec>h2{margin:0 0 12px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
.pt-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}
.pt-stat b{display:block;font-size:22px;font-variant-numeric:tabular-nums}.pt-stat span{color:var(--mut);font-size:12.5px}
.pt-status{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.pt-status .t{color:var(--mut);font-size:13px}
.pt-wrap{overflow-x:auto}
.pt-months{display:grid;grid-template-columns:repeat(53,minmax(11px,1fr));gap:3px;font-size:11px;color:var(--mut);min-width:700px;height:16px}
.pt-months span{grid-row:1;white-space:nowrap}
.pt-grid{display:grid;grid-template-columns:repeat(53,minmax(11px,1fr));grid-template-rows:repeat(7,auto);grid-auto-flow:column;gap:3px;min-width:700px}
.pt-c{aspect-ratio:1;border-radius:3px;background:var(--line)}
.pt-c.e{background:transparent}
.pt-c.l1{background:color-mix(in srgb,var(--acc) 28%,var(--card))}.pt-c.l2{background:color-mix(in srgb,var(--acc) 50%,var(--card))}
.pt-c.l3{background:color-mix(in srgb,var(--acc) 75%,var(--card))}.pt-c.l4{background:var(--acc)}
.pt-leg{display:flex;gap:4px;align-items:center;justify-content:flex-end;margin-top:8px;color:var(--mut);font-size:12px}
.pt-leg .pt-c{width:12px;aspect-ratio:1}
.pt-tabs{display:flex;gap:6px;margin-bottom:12px}
.pt-tabs button.on{border-color:var(--acc);color:var(--acc)}
.pt-game{display:grid;grid-template-columns:44px 1fr auto;gap:12px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}
.pt-game:first-of-type{border-top:0}
.pt-game img,.pt-game .ph{width:44px;height:44px;border-radius:8px;background:var(--line);object-fit:cover}
.pt-game a{color:var(--fg);font-weight:600;text-decoration:none}.pt-game a:hover{color:var(--acc)}
.pt-bar{height:5px;border-radius:99px;background:var(--line);margin-top:6px;overflow:hidden}.pt-bar i{display:block;height:100%;background:var(--acc)}
.pt-game .d{font-variant-numeric:tabular-nums;font-weight:600}
.pt-empty{color:var(--mut);padding:6px 0;text-align:center}
.pt-rec{display:grid;grid-template-columns:150px 1fr auto;gap:12px;padding:6px 0;border-top:1px solid var(--line);font-size:13px}
.pt-rec:first-of-type{border-top:0}.pt-rec .w{color:var(--mut)}
`);

// ── loading ──────────────────────────────────────────────────────────────────
/** Who is signed in, which accounts have data, and whose data to show (follows the signed-in account until the user picks one). */
async function loadPeople() {
  me = await signedInUser();
  if (me) await migratePlaytime(chrome.storage.local, me.id, Date.now()); // legacy unscoped data goes to the signed-in account, once
  users = await usersWithData(chrome.storage.local, [K_PREFIX], me?.id ?? null);
  if (!pickedByUser || viewing === null || !users.includes(viewing)) viewing = me?.id ?? users[0] ?? null;
  people = await namesFor(chrome.storage.local, users, me);
}

async function load() {
  const today = dayKey(Date.now());
  const got = await chrome.storage.local.get([...playtimeKeys(today, viewing), K_META, K_NAMES]); // viewing null -> only the global ones
  const s = await loadSettings();
  data = {
    days: mergeMonths(got, viewing), recent: (got[scopedKey(K_RECENT, viewing) ?? ""] as Session[]) ?? [], games: (got[scopedKey(K_GAMES, viewing) ?? ""] as Record<string, GameInfo>) ?? {},
    meta: (got[K_META] as Meta) ?? {}, names: (got[K_NAMES] as Record<string, Name>) ?? {}, track: s["playtime.track"] === true,
  };
}

async function lookup(ids: string[]) {
  const real = ids.filter((u) => /^\d+$/.test(u) && u !== UNKNOWN && !tried.has(u));
  real.forEach((u) => tried.add(u));
  const needNames = real.filter((u) => !data.names[u]);
  const needIcons = real.filter((u) => !icons.has(u));
  const jobs: Promise<void>[] = [];
  if (needNames.length) jobs.push(fetch(`https://games.roblox.com/v1/games?universeIds=${needNames.join(",")}`).then((r) => r.json()).then(async (j: { data?: { id: number; name: string; rootPlaceId: number }[] }) => {
    for (const g of j.data ?? []) data.names[String(g.id)] = { n: String(g.name), rp: g.rootPlaceId };
    await chrome.storage.local.set({ [K_NAMES]: data.names });
  }).catch(() => { /* names stay as ids */ }));
  if (needIcons.length) jobs.push(fetch(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${needIcons.join(",")}&returnPolicy=PlaceHolder&size=128x128&format=Webp&isCircular=false`).then((r) => r.json())
    .then((j: { data?: { targetId: number; imageUrl?: string | null }[] }) => { for (const t of j.data ?? []) if (t.imageUrl) icons.set(String(t.targetId), t.imageUrl); }).catch(() => { /* placeholders */ }));
  if (jobs.length) { await Promise.all(jobs); render(); }
}

// ── rendering ────────────────────────────────────────────────────────────────
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
const STATUS: Record<string, string> = {
  playing: "In a game right now.", idle: "Not in a game.", loggedout: "Not logged in to Roblox in this browser. Paused for 10 minutes.",
  ratelimited: "Roblox asked us to slow down. Backing off.", error: "Last check failed. Backing off.",
};

function gameName(u: string): string {
  if (u === OTHER) return "Other games (daily cap)";
  if (u === UNKNOWN) return "Unknown game";
  return data.names[u]?.n ?? `Game ${u}`;
}

function render() {
  const today = dayKey(Date.now());
  const totals = dayTotals(data.days);
  const grid = buildGrid(today, totals);
  const last = data.meta.statusAt ? ` Last check ${new Date(data.meta.statusAt).toLocaleTimeString()}.` : "";

  const status = h("section", { class: "pt-sec pt-status", id: "pt-status" },
    h("div", null,
      h("b", null, data.track ? "Tracking is on" : "Tracking is off"),
      h("div", { class: "t" }, data.track ? (STATUS[data.meta.status ?? ""] ?? "Waiting for the first check (once a minute).") + last
        : "Turn it on to start recording (checks once a minute while you are logged in to Roblox).")),
    h("button", { id: "pt-toggle", onclick: async () => { await saveSettings({ "playtime.track": !data.track }); data.track = !data.track; render(); } },
      data.track ? "Turn off" : "Turn on tracking"));

  const stat = (label: string, v: string) => h("div", { class: "pt-stat" }, h("b", null, v), h("span", null, label));
  const stats = h("section", { class: "pt-sec", id: "pt-stats" }, h("div", { class: "pt-stats" },
    stat("Today", formatDuration(totalInWindow(data.days, today, 1))),
    stat("Last 7 days", formatDuration(totalInWindow(data.days, today, 7))),
    stat("Last 30 days", formatDuration(totalInWindow(data.days, today, 30))),
    stat("Last 365 days", formatDuration(totalInWindow(data.days, today, 365))),
    stat("Days played (365)", String(playedDays(data.days, today, 365)))));

  const cells = grid.cols.flatMap((col) => col.map((c) => c
    ? h("div", { class: `pt-c l${c.level}`, title: `${fmtDay(c.day)}: ${c.minutes ? formatDuration(c.minutes) : "no play"}`, "data-day": c.day, "data-min": c.minutes })
    : h("div", { class: "pt-c e" })));
  const monthRow = h("div", { class: "pt-months" }, grid.monthLabels.map((m) => h("span", { style: { gridColumn: String(m.col + 1) } }, MONTHS[m.month])));
  const heat = h("section", { class: "pt-sec", id: "pt-heat" }, h("h2", null, "Last year"),
    h("div", { class: "pt-wrap" }, monthRow, h("div", { class: "pt-grid" }, cells)),
    h("div", { class: "pt-leg" }, "Less", [0, 1, 2, 3, 4].map((l) => h("div", { class: `pt-c l${l}` })), "More"));

  const top = topGames(data.days, today, range, 10);
  const max = top[0]?.minutes || 1;
  lookup(top.map((t) => t.u));
  const tabs = h("div", { class: "pt-tabs" }, [7, 30, 365].map((n) =>
    h("button", { class: n === range ? "on" : "", "data-range": n, onclick: () => { range = n; render(); } }, n === 365 ? "1 year" : `${n} days`)));
  const topSec = h("section", { class: "pt-sec", id: "pt-top" }, h("h2", null, "Top games"), tabs,
    top.length ? top.map((t) => {
      const nm = data.names[t.u];
      const rp = nm?.rp || data.games[t.u]?.rp;
      const img = icons.get(t.u);
      return h("div", { class: "pt-game" },
        img ? h("img", { src: img, alt: "", loading: "lazy" }) : h("div", { class: "ph" }),
        h("div", null, rp ? h("a", { href: `https://www.roblox.com/games/${rp}`, target: "_blank", rel: "noreferrer" }, gameName(t.u)) : h("span", { style: { fontWeight: "600" } }, gameName(t.u)),
          h("div", { class: "pt-bar" }, h("i", { style: { width: `${Math.max(2, Math.round((t.minutes / max) * 100))}%` } }))),
        h("div", { class: "d" }, formatDuration(t.minutes)));
    }) : h("div", { class: "pt-empty" }, emptyArt("playtime"), "No tracked play in this period yet."));

  const rec = data.recent.slice().reverse().slice(0, 15);
  const recSec = h("section", { class: "pt-sec", id: "pt-recent" }, h("h2", null, "Recent sessions (last 7 days)"),
    rec.length ? rec.map((s) => h("div", { class: "pt-rec" },
      h("span", { class: "w" }, new Date(s.s).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })),
      h("span", null, gameName(s.u)), h("b", null, formatDuration(s.n)))) : h("div", { class: "pt-empty" }, "Nothing recorded in the last 7 days."));

  const bar = viewerBar({ signedIn: me?.id ?? null, viewing, ids: users, names: people, what: "playtime", onPick: (id) => { viewing = id; pickedByUser = true; void load().then(render); } });
  root.replaceChildren(bar, status, stats, heat, topSec, recSec);
}

// ── buttons ──────────────────────────────────────────────────────────────────
document.getElementById("pt-export")!.addEventListener("click", () => {
  const blob = { format: "roxtra-playtime", version: 1, exportedAt: new Date().toISOString(), userId: viewing, days: data.days, recent: data.recent, games: data.games, names: data.names };
  const url = URL.createObjectURL(new Blob([JSON.stringify(blob, null, 2)], { type: "application/json" }));
  h("a", { href: url, download: "roxtra-playtime.json" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast("Exported");
});
document.getElementById("pt-delete")!.textContent = "Delete this account's data";
document.getElementById("pt-delete")!.addEventListener("click", async () => {
  if (viewing === null) { toast("No account selected"); return; }
  if (!confirm(`Delete ALL tracked playtime of ${nameLabel(viewing, people)} on this device? Other accounts are not touched. This cannot be undone.`)) return;
  const keys = await storageKeys(chrome.storage.local);
  await chrome.storage.local.remove(playtimeKeysOfUser(keys, viewing));
  await load(); render(); toast("Deleted");
});

let refreshT = 0;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !Object.keys(ch).some((k) => k.startsWith(K_PREFIX) && k !== K_NAMES || k === "roxtra.settings")) return;
  clearTimeout(refreshT);
  refreshT = window.setTimeout(() => void load().then(render), 300);
});
// the account may have been switched in another tab: look again when this tab is shown (at most once a minute, one request)
let lastLook = Date.now();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || Date.now() - lastLook < 60_000) return;
  lastLook = Date.now();
  void loadPeople().then(load).then(render);
});

void loadPeople().then(load).then(render);
