// Game page overview (games.overview): a compact stats strip under the title (playing now with a players-this-session sparkline,
// visits, favourites, like-ratio bar, server size, genre, created / updated), your playtime chip (playtime.ts puts it in the strip),
// copy buttons for the place and universe IDs, Creator Hub links when you can manage the experience, and a lazy
// "More from this creator" row at the end of the About tab. Also Live Update (games.liveStats): Roblox's own Active / Favorites /
// Visits stats follow the same once-a-minute read.
// A lazy ES module (content/overview-ui.js), imported by pages/game.ts only while games.overview or games.liveStats is on.
// Cost: ONE games read per minute (shared by the strip, the sparkline and Live Update), only while the tab is visible; the votes read
// every 5 minutes; the creator row only once it scrolls into view. No page-wide observers.
// Live Update idea from RoGold v2.1.2 ("Live Update", main-1.js:113030); the code is ROXTRA's own.
import { rbx } from "../shared/api";
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings } from "../shared/settingsCore";
import { viewerId } from "../shared/session";
import { agoText, exactText } from "../shared/updatedAgo";
import * as O from "../shared/gameOverview";
import { gameContext, type GameContext } from "./gameTab";

const CSS = `
#rx-ov{display:flex;flex-direction:column;gap:6px;margin:8px 0 4px;width:100%;max-width:300px;color:var(--rx-text);font:400 12px/1.35 var(--rx-font);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-ov .rx-ov-grid{display:grid;grid-template-columns:1.25fr 1fr 1fr;gap:4px}
#rx-ov .rx-ov-c{min-width:0;padding:5px 8px;border-radius:var(--rx-r2);background:var(--rx-surface-1)}
#rx-ov .rx-ov-c b{display:block;font:700 15px/1.2 var(--rx-font);color:var(--rx-text-strong);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-ov .rx-ov-c>span{display:flex;align-items:center;gap:4px;color:var(--rx-text-muted);font-size:11px;white-space:nowrap}
#rx-ov .rx-ov-dot{width:6px;height:6px;border-radius:50%;background:var(--rx-pos);flex:none;box-shadow:0 0 0 0 var(--rx-pos);animation:rx-ov-pulse 2.4s var(--rx-ease) infinite}
@keyframes rx-ov-pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--rx-pos) 60%,transparent)}70%,100%{box-shadow:0 0 0 5px transparent}}
@media (prefers-reduced-motion:reduce){#rx-ov .rx-ov-dot{animation:none}}
#rx-ov .rx-ov-pl{display:flex;align-items:center;gap:4px}#rx-ov .rx-ov-pl>b{min-width:0;overflow:hidden;text-overflow:ellipsis}
#rx-ov svg.rx-ov-sp{flex:none;width:40px;height:16px;overflow:visible}#rx-ov svg.rx-ov-sp path{fill:none;stroke:var(--rx-pos);stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
#rx-ov .rx-ov-like{display:flex;align-items:center;gap:8px}
#rx-ov .rx-ov-bar{flex:1;height:6px;border-radius:var(--rx-pill);background:color-mix(in srgb,var(--rx-neg) 55%,var(--rx-surface-3));overflow:hidden}
#rx-ov .rx-ov-bar>i{display:block;height:100%;background:var(--rx-pos);border-radius:inherit;transition:width var(--rx-dur-3) var(--rx-ease)}
#rx-ov .rx-ov-like>span{color:var(--rx-text-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
#rx-ov .rx-ov-meta{color:var(--rx-text-muted);overflow-wrap:anywhere}
#rx-ov .rx-ov-foot{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px}
#rx-ov .rx-ov-foot #rx-playtime-chip{margin:0;height:22px;padding:0 8px;font:600 11px var(--rx-font)}
#rx-ov .rx-ov-btn{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:var(--rx-pill);border:1px solid var(--rx-line);background:var(--rx-surface-2);color:var(--rx-text);font:600 11px var(--rx-font);cursor:pointer;text-decoration:none!important;white-space:nowrap}
#rx-ov .rx-ov-btn:hover{border-color:var(--rx-emph);color:var(--rx-text-strong)}
.rx-live-li>.text-lead:not(.rx-live){display:none!important}
#rx-ovm{margin:24px 0 8px}#rx-ovm h2{margin:0 0 10px;font:700 20px/1.2 var(--rx-font);color:var(--rx-text-strong)}
#rx-ovm .rx-ovm-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px}
#rx-ovm a{display:block;min-width:0;color:inherit;text-decoration:none!important}
#rx-ovm .rx-ovm-img{aspect-ratio:1;border-radius:var(--rx-r3);background:var(--rx-surface-1);overflow:hidden}
#rx-ovm .rx-ovm-img img{width:100%;height:100%;object-fit:cover;display:block;transition:scale var(--rx-dur-2) var(--rx-ease)}
#rx-ovm a:hover .rx-ovm-img img{scale:1.04}
#rx-ovm .rx-ovm-nm{margin-top:6px;font:600 14px/1.25 var(--rx-font);color:var(--rx-text-strong);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#rx-ovm small{color:var(--rx-text-muted);font-size:12px}`;

const SVG = "http://www.w3.org/2000/svg";
const LIVE: [RegExp, keyof O.GameStats][] = [[/^(active|playing)/i, "playing"], [/^favou?rites?/i, "favorites"], [/^visits?/i, "visits"]];
const VOTES_EVERY = 5; // ticks (minutes)

type S = Record<string, unknown>;

async function readGame(id: number, fresh: boolean): Promise<O.GameStats | null> {
  // the first read shares api.ts's cache with the hover tips and the Updated stat; later ones are always live
  const r = await rbx<unknown>(`https://games.roblox.com/v1/games?universeIds=${id}`, fresh ? { ttl: 0, fresh: true, retry429: false } : { ttl: 50_000, retry429: false }).catch(() => null);
  return O.parseGame(r);
}
const readVotes = (id: number, fresh: boolean) =>
  rbx<unknown>(`https://games.roblox.com/v1/games/votes?universeIds=${id}`, fresh ? { ttl: 0, fresh: true, retry429: false } : { ttl: 300_000, retry429: false }).then(O.likeRatio).catch(() => null);

function copyBtn(label: string, value: string, tip: string): HTMLButtonElement {
  const b = h("button", { type: "button", class: "rx-ov-btn", title: tip }, label);
  b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(value); b.textContent = "Copied"; } catch { b.textContent = "Copy failed"; }
    setTimeout(() => { b.textContent = label; }, 1500);
  });
  return b;
}

function cell(label: string, extra?: Node): { el: HTMLElement; val: HTMLElement } {
  const val = h("b", null, "–");
  const el = h("div", { class: "rx-ov-c" }, extra ? h("div", { class: "rx-ov-pl" }, val, extra) : val, h("span", null, label));
  return { el, val };
}

function strip(ctx: GameContext) {
  const spark = document.createElementNS(SVG, "svg");
  spark.setAttribute("class", "rx-ov-sp"); spark.setAttribute("viewBox", "0 0 40 16"); spark.setAttribute("aria-hidden", "true");
  const line = document.createElementNS(SVG, "path");
  spark.append(line);
  const playing = cell("Playing now", spark), visits = cell("Visits"), favs = cell("Favorites");
  playing.el.querySelector("span")!.prepend(h("i", { class: "rx-ov-dot" }));
  const bar = h("i", { style: { width: "0%" } });
  const likeTxt = h("span", null, "");
  const like = h("div", { class: "rx-ov-like", hidden: true }, h("div", { class: "rx-ov-bar", role: "img" }, bar), likeTxt);
  const meta = h("div", { class: "rx-ov-meta" });
  const ptSlot = h("span", { id: "rx-ov-pt", style: { display: "contents" } });
  const foot = h("div", { class: "rx-ov-foot" }, ptSlot,
    copyBtn("Place ID", String(ctx.placeId), `Copy place ID ${ctx.placeId}`),
    copyBtn("Universe ID", String(ctx.universeId), `Copy universe ID ${ctx.universeId}`));
  const root = h("div", { id: "rx-ov", "data-rx": "overview" }, h("div", { class: "rx-ov-grid" }, playing.el, visits.el, favs.el), like, meta, foot);
  return { root, playing, visits, favs, line, spark, bar, like, likeTxt, meta, foot };
}

/** Roblox's stat value for `key`, with ROXTRA's live sibling (Roblox's own node is hidden, never edited). */
function liveStat(key: keyof O.GameStats): { ours: HTMLElement; roblox: string } | null {
  for (const li of document.querySelectorAll<HTMLElement>(".game-stat")) {
    const label = li.querySelector(".text-label")?.textContent?.trim() ?? "";
    if (!LIVE.some(([re, k]) => k === key && re.test(label))) continue;
    const theirs = li.querySelector<HTMLElement>(".text-lead:not(.rx-live)");
    let ours = li.querySelector<HTMLElement>(":scope > .rx-live");
    if (!ours) { ours = h("p", { class: (theirs?.className ?? "text-lead font-caption-body") + " rx-live" }); li.append(ours); li.classList.add("rx-live-li"); }
    return { ours, roblox: theirs?.textContent ?? "" };
  }
  return null;
}

async function moreFromCreator(ctx: GameContext, g: O.GameStats) {
  const c = g.creator;
  const pane = c && await waitFor<HTMLElement>(".tab-content.rbx-tab-content > #about, .tab-content.rbx-tab-content > .tab-pane.about", 15000);
  if (!c || !pane || document.getElementById("rx-ovm")) return;
  const box = h("section", { id: "rx-ovm", "aria-label": "More from this creator" });
  pane.append(box);
  const io = new IntersectionObserver(async (es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    const url = c.type === "Group" ? `https://games.roblox.com/v2/groups/${c.id}/gamesV2?accessFilter=2&limit=50&sortOrder=Desc`
      : `https://games.roblox.com/v2/users/${c.id}/games?accessFilter=2&limit=50&sortOrder=Desc`;
    const games = O.creatorGames(await rbx<unknown>(url, { ttl: 600_000, retry429: false }).catch(() => null), ctx.universeId, 6);
    if (!games.length) { box.remove(); return; }
    const icons = await rbx<{ data?: { targetId: number; imageUrl?: string | null }[] }>(
      `https://thumbnails.roblox.com/v1/games/icons?universeIds=${games.map((x) => x.universeId).join(",")}&size=256x256&format=Webp&isCircular=false`, { ttl: 600_000 }).catch(() => null);
    const src = new Map((icons?.data ?? []).map((d) => [d.targetId, d.imageUrl ?? ""]));
    box.append(h("h2", null, `More from ${c.name || "this creator"}`), h("div", { class: "rx-ovm-row" }, games.map((x) =>
      h("a", { href: `https://www.roblox.com/games/${x.placeId}`, title: x.name },
        h("div", { class: "rx-ovm-img" }, src.get(x.universeId) ? h("img", { src: src.get(x.universeId)!, alt: "", loading: "lazy" }) : null),
        h("div", { class: "rx-ovm-nm" }, x.name), h("small", null, `${O.compact(x.visits)} visits`)))));
  }, { rootMargin: "200px" });
  io.observe(box);
}

async function managerLinks(ctx: GameContext, foot: HTMLElement) {
  if (!await viewerId()) return;
  const r = await rbx<unknown>(`https://develop.roblox.com/v1/universes/multiget/permissions?ids=${ctx.universeId}`, { private: true, ttl: 600_000, retry429: false }).catch(() => null);
  if (!O.canManage(r, ctx.universeId)) return;
  const hub = O.creatorHub(ctx.universeId);
  foot.append(h("a", { class: "rx-ov-btn", href: hub.overview, target: "_blank", rel: "noopener", title: "Open this experience in Creator Hub" }, "Creator Hub"),
    h("a", { class: "rx-ov-btn", href: hub.analytics, target: "_blank", rel: "noopener", title: "Open this experience's analytics in Creator Hub" }, "Analytics"));
}

void (async () => {
  const s: S = await loadSettings();
  const showStrip = s["games.overview"] === true, live = s["games.liveStats"] === true;
  if (!showStrip && !live) return;
  const ctx = await gameContext();
  if (!ctx) return;
  injectStyle("rx-ov-css", CSS);
  const first = await readGame(ctx.universeId, false);
  if (!first) return;
  let ui: ReturnType<typeof strip> | null = null;
  if (showStrip) {
    const host = await waitFor<HTMLElement>(".game-title-container", 20000);
    if (host && !document.getElementById("rx-ov")) {
      ui = strip(ctx);
      host.append(ui.root);
      const chip = document.getElementById("rx-playtime-chip");
      if (chip) ui.foot.querySelector("#rx-ov-pt")!.append(chip); // playtime.ts mounts into #rx-ov-pt when it comes later
      void managerLinks(ctx, ui.foot);
      if (s["games.creatorMore"] === true) void moreFromCreator(ctx, first);
    }
  }
  const key = `rx.ov.sp.${ctx.universeId}`;
  let series: O.Sample[] = [];
  try { series = JSON.parse(sessionStorage.getItem(key) ?? "[]") as O.Sample[]; } catch { /* ignore */ }
  let votes = await readVotes(ctx.universeId, false), ticks = 0;

  const paint = (g: O.GameStats) => {
    if (g.playing !== null) {
      series = O.pushSample(series, Date.now(), g.playing);
      try { sessionStorage.setItem(key, JSON.stringify(series)); } catch { /* ignore */ }
    }
    if (live) {
      if (!document.querySelector(".game-stat")) void waitFor(".game-stat", 15000).then((x) => x && paint(g));
      else for (const [, k] of LIVE) {
        const n = g[k] as number | null, st = n === null ? null : liveStat(k);
        if (st) { const t = O.statText(n!, st.roblox); if (st.ours.textContent !== t) st.ours.textContent = t; st.ours.title = `${n!.toLocaleString()} (live, Roxtra)`; }
      }
    }
    if (!ui) return;
    const set = (c: { val: HTMLElement; el: HTMLElement }, n: number | null, what: string) => {
      const t = n === null ? "–" : O.compact(n);
      if (c.val.textContent !== t) c.val.textContent = t;
      c.el.title = n === null ? "" : `${n.toLocaleString()} ${what}`;
    };
    set(ui.playing, g.playing, "playing now");
    set(ui.visits, g.visits, "visits");
    set(ui.favs, g.favorites, "favorites");
    ui.line.setAttribute("d", O.sparkPath(series, 40, 16));
    const d = O.sessionDelta(series);
    ui.spark.style.display = series.length > 1 ? "" : "none";
    if (d !== null) ui.playing.el.title += `\nThis session: ${d >= 0 ? "+" : ""}${d.toLocaleString()} since ${new Date(series[0][0]).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} (${series.length} readings, one a minute while this tab is open)`;
    if (votes) {
      ui.like.hidden = false;
      ui.bar.style.width = `${votes.pct}%`;
      ui.likeTxt.textContent = `${votes.pct.toFixed(1)}% liked`;
      ui.like.title = `${votes.up.toLocaleString()} likes · ${votes.down.toLocaleString()} dislikes`;
    }
    const now = Date.now();
    const bits = [g.maxPlayers ? `${g.maxPlayers} per server` : "", g.genre,
      g.created ? `Created ${new Date(g.created).toLocaleDateString(undefined, { year: "numeric", month: "short" })}` : "",
      g.updated ? `Updated ${agoText(g.updated, now)}` : ""].filter(Boolean);
    const text = bits.join(" · ");
    if (ui.meta.textContent !== text) ui.meta.textContent = text;
    ui.meta.title = g.updated ? `Updated ${exactText(g.updated)}` : "";
  };
  paint(first);

  // one timer, once a minute, only while the tab is visible; a hidden tab makes no request at all
  let timer = 0, busy = false;
  const tick = async () => {
    timer = 0;
    if (busy || document.visibilityState === "hidden") return;
    busy = true;
    ticks++;
    const [g, v] = await Promise.all([readGame(ctx.universeId, true), ticks % VOTES_EVERY === 0 ? readVotes(ctx.universeId, true) : Promise.resolve(votes)]);
    if (v) votes = v;
    if (g) paint(g);
    busy = false;
    schedule();
  };
  const schedule = () => { if (!timer && document.visibilityState !== "hidden") timer = window.setTimeout(() => void tick(), O.SAMPLE_MS); };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { clearTimeout(timer); timer = 0; return; }
    // back on the tab: read now if the last reading is a minute old, else wait out the minute
    const last = series[series.length - 1]?.[0] ?? 0;
    if (Date.now() - last >= O.SAMPLE_MS) void tick(); else schedule();
  });
  schedule();
})();
