// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-276.js (profile "Game Completion" UI shape, phase weights) + chunk-129.js (walker)
// "Game completion" card on /users/<id>/profile: badge progress across every game the user has badges in.
// Resource-heavy, so it NEVER starts by itself: only the Start button begins a walk (Cancel stops it, nothing is saved for a
// cancelled run). Saved results (chrome.storage.local, 7 days, newest 20 users) are shown on load without any request.
// Roblox endpoints only: badges v1 (user list, universe lists), games multiget-place-details, universes v1 place lookup.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { ApiError, rbx } from "../shared/api";
import { readMine, writeMine } from "../shared/userData";
import {
  Refused, cacheStale, cacheUsable, fmtPct, gameProgress, normalizeCache, overall, putCache, sortGames, walkCompletion,
  type CacheEntry, type Deps, type Filter, type Progress, type SortKey, type UniBadge, type UserBadge,
} from "../shared/completion";

const CSS = `
#rx-gc{margin:12px 0;padding:10px 14px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font:13px/1.4 var(--rx-font)}
#rx-gc.rx-float{position:fixed;left:16px;bottom:64px;z-index:9998;width:min(360px,calc(100vw - 32px));box-shadow:var(--rx-shadow-2);margin:0}
#rx-gc *{box-sizing:border-box}
#rx-gc [hidden]{display:none!important}
#rx-gc .rx-hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#rx-gc h3{margin:0;font-size:14px;font-weight:700;color:var(--rx-text-strong)}
#rx-gc .rx-sub{font-size:12px;opacity:.7}
#rx-gc .rx-btn{cursor:pointer;border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;border-radius:var(--rx-r2);padding:4px 12px;font:600 12px var(--rx-font)}
#rx-gc .rx-btn:hover:not(:disabled){border-color:var(--rx-emph)}
#rx-gc .rx-btn:disabled{opacity:.5;cursor:default}
#rx-gc .rx-hd .rx-btn{margin-left:auto}
#rx-gc .rx-run{margin-top:8px;display:flex;flex-direction:column;gap:6px}
#rx-gc .rx-bar{height:8px;border-radius:99px;background:var(--rx-surface-0);border:1px solid var(--rx-line);overflow:hidden}
#rx-gc .rx-bar>i{display:block;height:100%;width:0;background:var(--rx-emph);transition:width var(--rx-dur-2) var(--rx-ease)}
#rx-gc .rx-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#rx-gc .rx-msg{margin-top:8px;padding:6px 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);font-size:12px}
#rx-gc .rx-total{margin-top:8px;font-weight:700;font-size:15px;color:var(--rx-text-strong)}
#rx-gc select{font:12px var(--rx-font);color:inherit;background:var(--rx-surface-0);border:1px solid var(--rx-line);border-radius:var(--rx-r2);padding:3px 6px}
#rx-gc .rx-list{margin:8px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;max-height:340px;overflow:auto}
#rx-gc .rx-g{display:grid;grid-template-columns:1fr auto;gap:2px 10px}
#rx-gc .rx-g a{color:var(--rx-link);text-decoration:none;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-gc .rx-g a:hover{text-decoration:underline}
#rx-gc .rx-g .rx-n{font-size:12px;opacity:.8;white-space:nowrap}
#rx-gc .rx-g .rx-bar{grid-column:1/-1;height:6px}
#rx-gc .rx-hint{font-size:11px;opacity:.6;margin-top:6px}
`;

const KEY = "roxtra.completion.v1";
const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
const SHOWN = 25;
const fmtDate = (ms: number) => new Date(ms).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  if (signal?.aborted) { rej(new DOMException("aborted", "AbortError")); return; }
  const t = setTimeout(() => { signal?.removeEventListener("abort", onAbort); res(); }, ms);
  const onAbort = () => { clearTimeout(t); rej(new DOMException("aborted", "AbortError")); };
  signal?.addEventListener("abort", onAbort, { once: true });
});

const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);

// ── Roblox calls (all GET, read-only; rate-limit retries are done by the walker, so retry429 is off) ──
function makeDeps(): Deps {
  const get = <T>(url: string, ttl = 60_000) => rbx<T>(url, { ttl, retry429: false });
  const page = (cursor: string) => (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
  return {
    sleep,
    async userBadgesPage(cursor) {
      const r = await get<{ data?: unknown[]; nextPageCursor?: string | null }>(`https://badges.roblox.com/v1/users/${uid}/badges?limit=100&sortOrder=Desc${page(cursor)}`, 0);
      const data: UserBadge[] = [];
      for (const raw of r.data ?? []) {
        const b = raw as { id?: unknown; enabled?: unknown; statistics?: { awardedCount?: unknown }; awarder?: { id?: unknown; name?: unknown } };
        const id = posInt(b?.id), placeId = posInt(b?.awarder?.id);
        if (id && placeId) data.push({ id, placeId, enabled: b.enabled !== false, awardedCount: Number(b.statistics?.awardedCount) || 0, placeName: typeof b.awarder?.name === "string" ? b.awarder.name : "" });
      }
      return { data, nextPageCursor: r.nextPageCursor ?? null };
    },
    async placeDetails(ids) {
      const r = await get<{ placeId?: number; universeId?: number; name?: string }[]>(
        `https://games.roblox.com/v1/games/multiget-place-details?${ids.map((i) => `placeIds=${i}`).join("&")}`, 300_000);
      const out = new Map<number, { universeId: number; name: string }>();
      for (const d of Array.isArray(r) ? r : []) { const p = posInt(d?.placeId), u = posInt(d?.universeId); if (p && u) out.set(p, { universeId: u, name: typeof d.name === "string" ? d.name : "" }); }
      return out;
    },
    async placeUniverse(placeId) {
      const r = await get<{ universeId?: number | null }>(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`, 600_000);
      return posInt(r?.universeId);
    },
    async universeBadgesPage(universeId, cursor) {
      const r = await get<{ data?: { id?: unknown; enabled?: unknown; statistics?: { awardedCount?: unknown } }[]; nextPageCursor?: string | null }>(
        `https://badges.roblox.com/v1/universes/${universeId}/badges?limit=100&sortOrder=Asc${page(cursor)}`, 300_000);
      const data: UniBadge[] = [];
      for (const b of r.data ?? []) { const id = posInt(b?.id); if (id) data.push({ id, enabled: b.enabled !== false, awardedCount: Number(b.statistics?.awardedCount) || 0 }); }
      return { data, nextPageCursor: r.nextPageCursor ?? null };
    },
  };
}

// ── cache ──
// Saved results are per Roblox account (roxtra.completion.v1@<viewer id>; inside, one entry per profile that account walked).
// Logged out: nothing is read and nothing is saved (the walk itself still works, it just is not remembered).
const readCache = async () => normalizeCache(await readMine(KEY));
const writeCache = async (e: CacheEntry) => { await writeMine(KEY, putCache(await readCache(), uid, e)); };

// ── progress (RoGold's phase weights: badges 15, places 30, totals 40..95, done 100) ──
const progressPercent = (p: Progress): number =>
  p.phase === "badges" ? 15 : p.phase === "places" ? 30 : p.phase === "totals" ? 40 + (p.done / Math.max(p.total, 1)) * 55 : 100;
const phaseText = (p: Progress): string =>
  p.phase === "badges" ? `Reading badges... ${p.badgesFetched} found in ${p.gamesFound} games`
    : p.phase === "places" ? "Looking up the games..."
      : p.phase === "totals" ? `Counting each game's badges... ${p.done}/${p.total}`
        : "Done";

function main() {
  if (!uid) return;
  void (async () => {
    const s = await loadSettings();
    if (!s["completion.enabled"]) return;
    injectStyle("roxtra-completion", CSS);

    let entry: CacheEntry | null = null;
    let sort: SortKey = "completion", filter: Filter = "attainable", showAll = false;
    let ac: AbortController | null = null;

    const sub = h("span", { class: "rx-sub" }, "Badge progress in every game this player has badges in.");
    const start = h("button", { type: "button", class: "rx-btn", "data-rx": "start" }, "Start");
    const cancel = h("button", { type: "button", class: "rx-btn", "data-rx": "cancel", hidden: true }, "Cancel");
    const barFill = h("i", null);
    const bar = h("div", { class: "rx-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0" }, barFill);
    const status = h("div", { class: "rx-sub", "aria-live": "polite", "data-rx": "status" });
    const run = h("div", { class: "rx-run", "data-rx": "run", hidden: true }, bar, h("div", { class: "rx-row" }, status, cancel));
    const msg = h("div", { class: "rx-msg", "data-rx": "msg", role: "status", hidden: true });
    const results = h("div", { "data-rx": "results" });
    const card = h("section", { id: "rx-gc" }, h("div", { class: "rx-hd" }, h("h3", null, "Game completion"), sub, start), run, msg, results);

    const say = (text: string) => { msg.textContent = text; msg.hidden = !text; };

    function renderResults() {
      results.replaceChildren();
      if (!entry) { start.textContent = "Start"; return; }
      start.textContent = "Refresh";
      const ov = overall(entry.games, filter);
      const sortSel = h("select", { "aria-label": "Sort games", onchange: (e: Event) => { sort = (e.target as HTMLSelectElement).value as SortKey; showAll = false; renderResults(); } },
        h("option", { value: "completion" }, "Completion %"), h("option", { value: "badges" }, "Badge count"), h("option", { value: "name" }, "Game name"));
      sortSel.value = sort;
      const filterSel = h("select", { "aria-label": "Which badges count", onchange: (e: Event) => { filter = (e.target as HTMLSelectElement).value as Filter; renderResults(); } },
        h("option", { value: "attainable" }, "Obtainable badges only"), h("option", { value: "all" }, "Count every badge"));
      filterSel.value = filter;
      const games = sortGames(entry.games, sort, filter);
      const shown = showAll ? games : games.slice(0, SHOWN);
      const ovBar = h("div", { class: "rx-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(ov.percent ?? 0)) },
        h("i", { style: { width: `${Math.min(ov.percent ?? 0, 100)}%` } }));
      results.append(
        h("div", { class: "rx-total", "data-rx": "overall" }, `Overall ${fmtPct(ov.percent)}`),
        h("div", { class: "rx-sub", "data-rx": "overall-detail" },
          `${ov.owned} of ${ov.total} ${filter === "attainable" ? "obtainable " : ""}badges in ${ov.counted} game${ov.counted === 1 ? "" : "s"}, ${ov.complete} finished${ov.empty ? `, ${ov.empty} with no obtainable badges` : ""}${ov.unknown ? `, ${ov.unknown} not counted (totals unavailable)` : ""}`),
        ovBar,
        h("div", { class: "rx-row", style: { marginTop: "8px" } }, sortSel, filterSel),
        h("ul", { class: "rx-list", "data-rx": "games" }, shown.map((g) => {
          const p = gameProgress(g, filter);
          return h("li", { class: "rx-g", "data-place": String(g.placeId) },
            h("a", { href: `/games/${g.placeId}/-`, title: g.name }, g.name),
            h("span", { class: "rx-n" }, p.total === null ? `${g.ownedCount} badge${g.ownedCount === 1 ? "" : "s"}${g.truncated ? " (too many to count)" : ""}` : p.total === 0 ? "no obtainable badges" : `${p.owned}/${p.total} ${fmtPct(p.percent)}`),
            h("div", { class: "rx-bar" }, h("i", { style: { width: `${Math.min(p.percent ?? 0, 100)}%` } })));
        })),
        ...(games.length > shown.length ? [h("button", { type: "button", class: "rx-btn", style: { marginTop: "8px" }, onclick: () => { showAll = true; renderResults(); } }, `Show all ${games.length} games`)] : []),
        h("div", { class: "rx-hint" }, `Saved ${fmtDate(entry.ts)}${cacheStale(entry, Date.now()) ? " (older than a day, press Refresh)" : ""}${entry.capped ? ". Only the newest 15,000 badges were read." : ""}. Stored in this browser only.`),
      );
    }

    function setRunning(on: boolean) {
      run.hidden = !on; cancel.hidden = !on; start.disabled = on;
      if (on) { barFill.style.width = "0%"; bar.setAttribute("aria-valuenow", "0"); }
    }
    const onProgress = (p: Progress) => {
      const pct = progressPercent(p);
      barFill.style.width = `${pct}%`; bar.setAttribute("aria-valuenow", String(Math.round(pct)));
      status.textContent = phaseText(p);
    };

    start.addEventListener("click", async () => {
      if (ac) return;
      ac = new AbortController();
      const mine = ac;
      say(""); setRunning(true); status.textContent = "Starting...";
      try {
        const r = await walkCompletion(makeDeps(), onProgress, mine.signal);
        if (r.aborted) { say("Cancelled. Nothing was saved."); }
        else if (r.games.length === 0) { say("This player has no badges to count (or hides them)."); }
        else {
          entry = { ts: Date.now(), games: r.games, badgesFetched: r.badgesFetched, capped: r.capped };
          await writeCache(entry).catch(() => {});
          if (r.unresolved > 0) say(`${r.unresolved} game${r.unresolved === 1 ? "" : "s"} could not be counted (Roblox kept refusing or the game has too many badges). Press Refresh to try again.`);
        }
      } catch (e) {
        if (e instanceof Refused) say("Roblox did not let Roxtra read this badge list (it needs you to be logged in, and some players hide theirs).");
        else if (e instanceof ApiError && e.status === 429) say("Roblox is rate limiting badge requests. Wait a minute and press Start again.");
        else say("Could not load the badges. Try again in a minute.");
      } finally { ac = null; setRunning(false); renderResults(); }
    });
    cancel.addEventListener("click", () => ac?.abort());
    addEventListener("pagehide", () => ac?.abort());

    // mount under the profile header (own card; same anchor as the other Roxtra profile cards)
    const overlay = await waitFor<HTMLElement>(".profile-header-overlay", 10_000);
    if (overlay) overlay.insertAdjacentElement("afterend", card);
    else { card.classList.add("rx-float"); document.body.append(card); }

    // saved results: a storage read only, no request
    const saved = (await readCache())[String(uid)];
    if (cacheUsable(saved, Date.now())) { entry = saved; renderResults(); }
  })();
}

main();
