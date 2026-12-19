// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-deferred/chunk-129.js:302-338 (be: place details in 50s), 528-733 (ae walker), 360-390 (De: awarded dates 100 per call, 100 ms apart); chunk-276.js:3370-4360 (list + badge pane, sorts, obtainable switch, "Not earned"/"Not counted"), 4575-4800 (phases and progress text)
// "Game completion" section at the end of a /users/<id>/profile: per-game badge completion across every game the player has a
// badge in. Started by a click only (it reads every badge the player owns, then each game's full badge list), can be stopped,
// and the finished scan is kept on this computer for 7 days (shared/completion.ts). RoGold's backend totals are replaced by the
// public badges.roblox.com universe lists; nothing is sent anywhere but Roblox. Loaded by pages/profile.ts (lazy) when
// completion.enabled is on.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { formatDate } from "../shared/dateFormat";
let dateFmt: unknown; // "Date format" (ui.dateFormat) for badge award dates
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { profileUserId } from "../shared/banned";
import { sectionHead } from "../shared/sectionHead";
import {
  CACHE_USERS, MAX_OWNED, MAX_UNIVERSE_PAGES, RETRY_DELAY, RETRY_ROUNDS, STALE_MS,
  evict, figure, groupGames, isObtainable, overall, parseOwnedPage, parsePlaceDetails, parseUniversePage, progress, rarity, readCache, sortBadges, sortGames,
  withTotals, type Badge, type Cached, type Game, type Mode, type SortBy,
} from "../shared/completion";

const ID = "rx-gc";
const KEY = (uid: number) => `roxtra.completion.${uid}`;
const INDEX = "roxtra.completion.index";
const PAGE_ROWS = 30, PAGE_BADGES = 60;

const CSS = `
#${ID}{margin:24px 0 0;color:var(--rx-text);font:14px/1.4 var(--rx-font)}
#${ID} *{box-sizing:border-box}
#${ID} [hidden]{display:none!important}
#${ID} .rx-gc-box{padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1)}
#${ID} .rx-gc-intro{margin:0 0 12px;color:var(--rx-text-muted);font-size:13px}
#${ID} .rx-gc-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:0 14px;border:0;border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:inset 0 0 0 1px var(--rx-line);font:600 13px var(--rx-font);cursor:pointer}
#${ID} .rx-gc-btn:hover{background:var(--rx-hover)}
#${ID} .rx-gc-btn.rx-gc-main{background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:none}
#${ID} .rx-gc-btn.rx-gc-main:hover{filter:brightness(1.08)}
#${ID} .rx-gc-meter{height:6px;border-radius:var(--rx-pill);background:var(--rx-surface-3);overflow:hidden}
#${ID} .rx-gc-meter>i{display:block;height:100%;width:0;border-radius:inherit;background:var(--rx-emph);transition:width var(--rx-dur-3) var(--rx-ease)}
#${ID} .rx-gc-meter.rx-gc-full>i{background:var(--rx-pos)}
#${ID} .rx-gc-run{display:flex;align-items:center;gap:12px;margin-top:4px}
#${ID} .rx-gc-run .rx-gc-meter{flex:1 1 auto}
#${ID} .rx-gc-status{margin-top:8px;font-size:12px;color:var(--rx-text-muted)}
#${ID} .rx-gc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px}
#${ID} .rx-gc-bar input[type=search],#${ID} .rx-gc-bar select{height:32px;padding:0 10px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-0);color:var(--rx-text-strong);font:13px var(--rx-font)}
#${ID} .rx-gc-bar input[type=search]{flex:1 1 180px;min-width:140px}
#${ID} .rx-gc-bar input[type=checkbox]{accent-color:var(--rx-emph);width:16px;height:16px;margin:0}
#${ID} .rx-gc-bar label{display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;white-space:nowrap}
#${ID} .rx-gc-sum{display:flex;flex-wrap:wrap;gap:4px 16px;margin-bottom:12px;font-size:13px}
#${ID} .rx-gc-sum b{color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
#${ID} .rx-gc-sum .rx-gc-age{margin-left:auto;color:var(--rx-text-muted)}
#${ID} ul{list-style:none;margin:0;padding:0}
#${ID} .rx-gc-game{border-top:1px solid var(--rx-line)}
#${ID} .rx-gc-game:first-child{border-top:0}
#${ID} .rx-gc-row{display:grid;grid-template-columns:40px minmax(0,1fr) minmax(80px,180px) 52px 28px;align-items:center;gap:12px;width:100%;padding:8px 4px;border:0;border-radius:var(--rx-r2);background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
#${ID} .rx-gc-row:hover{background:var(--rx-hover)}
#${ID} .rx-gc-ic{width:40px;height:40px;border-radius:var(--rx-r1);background:var(--rx-surface-3);object-fit:cover}
#${ID} .rx-gc-nm{min-width:0}
#${ID} .rx-gc-nm b{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--rx-text-strong);font-weight:600}
#${ID} .rx-gc-nm small{display:block;font-size:12px;color:var(--rx-text-muted)}
#${ID} .rx-gc-pc{text-align:right;font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
#${ID} .rx-gc-chev{width:16px;height:16px;justify-self:center;border-right:2px solid var(--rx-text-muted);border-bottom:2px solid var(--rx-text-muted);transform:translateY(-3px) rotate(45deg) scale(.6);transition:transform var(--rx-dur-2) var(--rx-ease)}
#${ID} .rx-gc-row[aria-expanded=true] .rx-gc-chev{transform:translateY(2px) rotate(225deg) scale(.6)}
#${ID} .rx-gc-det{padding:4px 4px 16px 56px;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#${ID} .rx-gc-dhead{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:8px;font-size:12px;color:var(--rx-text-muted)}
#${ID} .rx-gc-dhead a{margin-left:auto;color:var(--rx-link);font-weight:600;text-decoration:underline}
#${ID} .rx-gc-badges{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
#${ID} .rx-gc-b{display:flex;gap:10px;align-items:flex-start;padding:8px;border-radius:var(--rx-r2);background:var(--rx-surface-2);box-shadow:inset 0 0 0 1px var(--rx-line)}
#${ID} .rx-gc-b.rx-gc-no{opacity:.62}
#${ID} .rx-gc-b img{flex:none;width:44px;height:44px;border-radius:50%;background:var(--rx-surface-3)}
#${ID} .rx-gc-b div{min-width:0}
#${ID} .rx-gc-b b{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px;color:var(--rx-text-strong)}
#${ID} .rx-gc-b small{display:block;font-size:12px;color:var(--rx-text-muted)}
#${ID} .rx-gc-b .rx-gc-st{color:var(--rx-pos);font-weight:600}
#${ID} .rx-gc-b.rx-gc-no .rx-gc-st{color:var(--rx-text-muted)}
#${ID} .rx-gc-more{display:flex;justify-content:center;margin-top:8px}
#${ID} .rx-gc-empty{padding:16px 4px;color:var(--rx-text-muted);text-align:center}
`;

type Run = { stop: boolean };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmt = (n: number) => n.toLocaleString();
const pct = (p: number | null) => (p === null ? "–" : `${(p > 99.9 && p < 100 ? 99.9 : p).toFixed(1).replace(/\.0$/, "")}%`); // never rounds a near-miss up to 100%
const slug = (s: string) => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "game";
function ago(t: number): string {
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

// Full badge lists by universe, kept for this page only (the stored scan holds the per-game totals, not the lists)
const lists = new Map<number, Badge[] | null>();

async function universeBadges(universeId: number, run?: Run): Promise<Badge[] | null> {
  if (lists.has(universeId)) return lists.get(universeId)!;
  const all: Badge[] = [];
  let cursor = "";
  for (let page = 0; page < MAX_UNIVERSE_PAGES; page++) {
    if (run?.stop) throw new Error("stopped");
    const r = await rbx<unknown>(`https://badges.roblox.com/v1/universes/${universeId}/badges?limit=100&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 600_000, mirror: false });
    const { rows, next } = parseUniversePage(r);
    all.push(...rows);
    if (!next) { lists.set(universeId, all); return all; }
    cursor = next;
  }
  lists.set(universeId, null); // too many badges: total unknown
  return null;
}

async function resolvePlaces(placeIds: number[], run: Run): Promise<Map<number, { universeId: number; name: string }>> {
  const out = new Map<number, { universeId: number; name: string }>();
  let authed = true;
  for (let i = 0; i < placeIds.length && authed && !run.stop; i += 50) {
    const q = placeIds.slice(i, i + 50).map((id) => `placeIds=${id}`).join("&");
    try {
      const r = await rbx<unknown>(`https://games.roblox.com/v1/games/multiget-place-details?${q}`, { ttl: 600_000, mirror: false });
      for (const [k, v] of parsePlaceDetails(r)) out.set(k, v);
    } catch { authed = false; } // logged out: this endpoint answers 401, use the public lookups below
  }
  // places the batch call did not answer: one public universe lookup each, then names in batches of 50
  const todo = placeIds.filter((p) => !out.has(p));
  const named: number[] = [];
  await pool(todo, 3, run, async (p) => {
    const r = await rbx<{ universeId?: number }>(`https://apis.roblox.com/universes/v1/places/${p}/universe`, { ttl: 3_600_000 }).catch(() => null);
    if (r && typeof r.universeId === "number" && r.universeId > 0) { out.set(p, { universeId: r.universeId, name: "" }); named.push(p); }
  });
  for (let i = 0; i < named.length && !run.stop; i += 50) {
    const chunk = named.slice(i, i + 50);
    const ids = chunk.map((p) => out.get(p)!.universeId);
    const r = await rbx<{ data?: { id?: number; name?: string }[] }>(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, { ttl: 600_000 }).catch(() => null);
    const names = new Map((r?.data ?? []).map((g) => [g?.id, g?.name ?? ""]));
    for (const p of chunk) { const v = out.get(p)!; v.name = names.get(v.universeId) || v.name; }
  }
  return out;
}

/** Run `fn` over `items`, `n` at a time (api.ts caps the tab at 4 requests; 3 leaves room for the rest of the page). */
async function pool<T>(items: T[], n: number, run: Run, fn: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && !run.stop) await fn(items[i++]);
  }));
}

async function scan(uid: number, run: Run, report: (p: number, text: string) => void): Promise<Cached | "empty" | "refused" | "stopped"> {
  // 1. every badge the player owns, newest first (RoGold: 100 per page, stop at 15,000)
  const owned: ReturnType<typeof parseOwnedPage>["rows"] = [];
  const places = new Set<number>();
  let cursor = "";
  for (;;) {
    if (run.stop) return "stopped";
    let r: unknown;
    try {
      r = await rbx<unknown>(`https://badges.roblox.com/v1/users/${uid}/badges?limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 0 });
    } catch {
      if (!owned.length) return "refused";
      break; // keep what was read
    }
    const { rows, next } = parseOwnedPage(r, owned.length);
    owned.push(...rows);
    for (const b of rows) places.add(b.placeId);
    report(progress("badges", owned.length), `Reading badges: ${fmt(owned.length)} in ${fmt(places.size)} games`);
    if (!next || owned.length >= MAX_OWNED) break;
    cursor = next;
  }
  if (!owned.length) return "empty";
  // 2. which game each awarding place belongs to
  report(progress("places"), `Finding ${fmt(places.size)} games`);
  const info = await resolvePlaces([...places], run);
  if (run.stop) return "stopped";
  let games = groupGames(owned, info);
  // 3. each game's full badge list (2 retry rounds for the ones that failed, RoGold's 5 s x round)
  const withU = games.filter((g) => g.universeId !== null);
  let done = 0;
  let todo = withU;
  for (let round = 0; round <= RETRY_ROUNDS && todo.length && !run.stop; round++) {
    if (round) await sleep(RETRY_DELAY * round);
    const failed: Game[] = [];
    await pool(todo, 3, run, async (g) => {
      try {
        const all = await universeBadges(g.universeId!, run);
        games = games.map((x) => (x.placeId === g.placeId ? withTotals(x, all) : x));
        done++;
        report(progress("totals", done, withU.length), `Counting badges per game: ${fmt(done)} of ${fmt(withU.length)}`);
      } catch { if (!run.stop) failed.push(g); }
    });
    todo = failed;
  }
  if (run.stop) return "stopped";
  return { t: Date.now(), uid, badges: owned.length, games };
}

async function save(c: Cached): Promise<void> {
  const g = await chrome.storage.local.get(INDEX).catch(() => ({} as Record<string, unknown>));
  const index = { ...((g[INDEX] as Record<string, number>) ?? {}), [KEY(c.uid)]: c.t };
  const drop = evict(index, CACHE_USERS);
  for (const k of drop) delete index[k];
  await chrome.storage.local.set({ [KEY(c.uid)]: c, [INDEX]: index }).catch(() => {});
  if (drop.length) await chrome.storage.local.remove(drop).catch(() => {});
}

async function main(): Promise<void> {
  const uid = profileUserId(location.pathname);
  if (!uid) return;
  const st = await loadSettings();
  if (!st["completion.enabled"]) return;
  dateFmt = st["ui.dateFormat"];
  const host = await waitFor<HTMLElement>(".profile-content", 20_000);
  if (!host || profileUserId(location.pathname) !== uid || document.getElementById(ID)) return;
  injectStyle("rx-gc-css", CSS);

  let run: Run | null = null;
  let data: Cached | null = readCache((await chrome.storage.local.get(KEY(uid)).catch(() => ({} as Record<string, unknown>)))[KEY(uid)], uid, Date.now());
  let mode: Mode = "obtainable", sortBy: SortBy = "completion", query = "", shown = PAGE_ROWS;
  const open = new Set<number>();

  const action = h("button", { type: "button", class: "rx-gc-btn", "data-rx": "action" });
  const box = h("div", { class: "rx-gc-box" });
  const section = h("section", { id: ID, "aria-label": "Game completion" }, sectionHead("Game completion", "Game completion", [action]), box);
  const inv = host.querySelector(":scope > #rx-pinv"); // the collapsed Inventory stays last (it appends itself at the end too)
  if (inv) inv.before(section); else host.append(section);

  function idle(note = ""): void {
    action.hidden = true;
    const load = h("button", { type: "button", class: "rx-gc-btn rx-gc-main", "data-rx": "load", onclick: () => void start() }, "Load game completion");
    box.replaceChildren(
      h("p", { class: "rx-gc-intro" }, note || "See how many badges this player has in every game they have a badge in, and what is left to get. It reads all of their badges, so big profiles take a minute."),
      load);
  }

  async function start(): Promise<void> {
    if (run) return;
    const me: Run = run = { stop: false };
    open.clear(); shown = PAGE_ROWS;
    const bar = h("i");
    const meter = h("div", { class: "rx-gc-meter", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": "Loading game completion" }, bar);
    const status = h("div", { class: "rx-gc-status", role: "status", "aria-live": "polite", "data-rx": "status" }, "Starting");
    const stop = h("button", { type: "button", class: "rx-gc-btn", "data-rx": "stop", onclick: () => { me.stop = true; } }, "Stop");
    box.replaceChildren(h("div", { class: "rx-gc-run" }, meter, stop), status);
    action.hidden = true;
    const res = await scan(uid, me, (p, text) => { bar.style.width = `${p}%`; meter.setAttribute("aria-valuenow", String(Math.round(p))); status.textContent = text; })
      .catch(() => "refused" as const);
    run = null;
    if (!section.isConnected) return;
    if (res === "stopped") return data ? render() : idle("Stopped. Nothing was saved.");
    if (res === "refused") return idle("Roblox didn't share this player's badges. Try again later.");
    if (res === "empty") return idle("This player has no badges yet.");
    data = res;
    void save(res);
    render();
  }

  function badgesPane(g: Game): HTMLElement {
    const pane = h("div", { class: "rx-gc-det", "data-rx": "badges" }, h("div", { class: "rx-gc-empty" }, "Loading badges"));
    void (async () => {
      const all = g.universeId ? await universeBadges(g.universeId).catch(() => undefined) : undefined;
      const mine = new Set(g.owned);
      const dates = new Map<number, string>();
      for (let i = 0; i < g.owned.length; i += 100) {
        if (i) await sleep(100); // RoGold De: 100 ms between date calls
        const ids = g.owned.slice(i, i + 100).join(",");
        const r = await rbx<{ data?: { badgeId?: number; awardedDate?: string }[] }>(`https://badges.roblox.com/v1/users/${uid}/badges/awarded-dates?badgeIds=${ids}`, { ttl: 600_000 }).catch(() => null);
        for (const d of r?.data ?? []) if (d?.badgeId && d.awardedDate) dates.set(d.badgeId, d.awardedDate);
      }
      if (!pane.isConnected) return;
      if (!all) {
        pane.replaceChildren(h("div", { class: "rx-gc-empty" }, all === null ? "This game has more than 1,000 badges, so ROXTRA doesn't list them." : "Roblox didn't share this game's badges."));
        return;
      }
      const rows = sortBadges(all.map((b) => ({ ...b, owned: mine.has(b.id), awardedAt: dates.get(b.id) })));
      const f = figure(g, mode);
      const grid = h("div", { class: "rx-gc-badges" });
      let n = 0;
      const more = h("div", { class: "rx-gc-more" });
      const add = () => {
        const next = rows.slice(n, n + PAGE_BADGES);
        n += next.length;
        for (const b of next) {
          const img = h("img", { alt: "", loading: "lazy", width: "44", height: "44" });
          void thumb("badges/icons", b.id, "150x150").then((u) => { if (u) img.src = u; });
          const counted = mode === "all" || isObtainable(b);
          const when = formatDate(b.awardedAt, dateFmt);
          grid.append(h("div", { class: `rx-gc-b${b.owned ? "" : " rx-gc-no"}`, title: b.desc || b.name },
            img, h("div", null, h("b", null, b.name),
              h("small", null, `${(b.rate * 100).toFixed(b.rate * 100 < 1 ? 2 : 1)}% · ${rarity(b.rate)}`),
              h("small", { class: "rx-gc-st" }, b.owned ? (when ? `Earned ${when}` : "Earned") : !b.enabled ? "Unavailable" : counted ? "Not earned" : "Not earned · not counted"))));
        }
        more.replaceChildren(n < rows.length ? h("button", { type: "button", class: "rx-gc-btn", onclick: add }, `Show more (${fmt(rows.length - n)})`) : "");
      };
      add();
      pane.replaceChildren(
        h("div", { class: "rx-gc-dhead" }, `${fmt(f.owned)} of ${f.total === null ? "?" : fmt(f.total)} ${mode === "obtainable" ? "obtainable " : ""}badges`,
          h("a", { href: `/games/${g.placeId}/${slug(g.name)}` }, "View game")),
        grid, more);
    })();
    return pane;
  }

  function render(): void {
    if (!data) return idle();
    action.hidden = false;
    action.textContent = "Refresh";
    action.onclick = () => void start();
    const sum = overall(data.games, mode);
    const stale = Date.now() - data.t > STALE_MS;
    const search = h("input", { type: "search", placeholder: "Search games", value: query, "aria-label": "Search games", "data-rx": "search" });
    const sort = h("select", { "aria-label": "Sort games", "data-rx": "sort" },
      ...([["completion", "Completion %"], ["badges", "Badge count"], ["name", "Game name"], ["recent", "Recently earned"]] as const)
        .map(([v, l]) => h("option", { value: v, selected: v === sortBy }, l)));
    const obt = h("input", { type: "checkbox", checked: mode === "obtainable", "data-rx": "obtainable" });
    const list = h("ul", { "data-rx": "list" });
    const more = h("div", { class: "rx-gc-more" });
    const paint = () => {
      const q = query.trim().toLowerCase();
      const all = sortGames(data!.games, sortBy, mode).filter((g) => !q || g.name.toLowerCase().includes(q));
      list.replaceChildren();
      for (const g of all.slice(0, shown)) list.append(gameRow(g));
      if (!all.length) list.append(h("li", { class: "rx-gc-empty" }, "No games match."));
      more.replaceChildren(all.length > shown ? h("button", { type: "button", class: "rx-gc-btn", "data-rx": "more", onclick: () => { shown += PAGE_ROWS; paint(); } }, `Show more (${fmt(all.length - shown)})`) : "");
    };
    search.addEventListener("input", () => { query = search.value; shown = PAGE_ROWS; paint(); });
    sort.addEventListener("change", () => { sortBy = sort.value as SortBy; paint(); });
    obt.addEventListener("change", () => { mode = obt.checked ? "obtainable" : "all"; render(); });
    box.replaceChildren(
      h("div", { class: "rx-gc-sum", "data-rx": "summary" },
        h("span", null, h("b", null, fmt(sum.games)), " games"),
        h("span", null, h("b", null, fmt(sum.badges)), " badges"),
        h("span", null, h("b", null, fmt(sum.complete)), " completed"),
        h("span", null, h("b", null, pct(sum.percent)), " overall"),
        h("span", { class: "rx-gc-age", title: new Date(data.t).toLocaleString() }, `${stale ? "Saved" : "Updated"} ${ago(data.t)}`)),
      h("div", { class: "rx-gc-bar" }, search, sort, h("label", { title: "Leave out badges that are disabled or that almost nobody has won" }, obt, "Obtainable badges only")),
      list, more);
    paint();
  }

  function gameRow(g: Game): HTMLElement {
    const f = figure(g, mode);
    const img = h("img", { class: "rx-gc-ic", alt: "", loading: "lazy", width: "40", height: "40" });
    if (g.universeId) void thumb("games/icons", g.universeId, "50x50").then((u) => { if (u) img.src = u; });
    const full = f.total !== null && f.total > 0 && f.owned >= f.total;
    const meter = h("div", { class: `rx-gc-meter${full ? " rx-gc-full" : ""}`, "aria-hidden": "true" }, h("i", { style: { width: `${f.percent ?? 0}%` } }));
    const row = h("button", { type: "button", class: "rx-gc-row", "aria-expanded": String(open.has(g.placeId)) },
      img, h("span", { class: "rx-gc-nm" }, h("b", null, g.name),
        h("small", null, f.total === null ? `${fmt(f.owned)} badge${f.owned === 1 ? "" : "s"} · total unknown` : `${fmt(f.owned)} of ${fmt(f.total)} badges${full ? " · complete" : ""}`)),
      meter, h("span", { class: "rx-gc-pc" }, pct(f.percent)), h("span", { class: "rx-gc-chev", "aria-hidden": "true" }));
    const li = h("li", { class: "rx-gc-game", "data-place": String(g.placeId) }, row);
    if (open.has(g.placeId)) li.append(badgesPane(g));
    row.addEventListener("click", () => {
      const on = !open.has(g.placeId);
      if (on) { open.add(g.placeId); li.append(badgesPane(g)); } else { open.delete(g.placeId); li.querySelector(".rx-gc-det")?.remove(); }
      row.setAttribute("aria-expanded", String(on));
    });
    return li;
  }

  if (data) render(); else idle();
  watchSettings((s) => { dateFmt = s["ui.dateFormat"]; if (!s["completion.enabled"]) { if (run) run.stop = true; section.remove(); } });
  addEventListener("pagehide", () => { if (run) run.stop = true; });
}

void main();
