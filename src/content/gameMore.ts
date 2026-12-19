// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-210.js (Smaller Game Page Thumbnail 12903/13694; BadgesInOwnTab 25664; Hidden Badges 4492, 5150-5225 + chunk-222.js:47-70 user badge scan; GameMusic 4390-4410, 20154-20464, 26024; OrganizableTabs 25658, 26688-26716; All-Ages Review Notice 12804-12879)
// Smaller game-page extras, one lazy ES module (content/gamemore-ui.js) imported by pages/game.ts only while one of them is on:
//  games.smallThumb   smaller picture/video at the top (CSS only)
//  games.tabOrder     drag the game tabs into your own order (CSS `order` on Roblox's <li>s, never moved; saved in localStorage)
//  games.badgeTab     the badge list in its own Badges tab (CSS shows only the badge list of the About pane; nothing is moved)
//  games.hiddenBadges a button that finds badges you earned here that the experience no longer lists (only on click)
//  games.topSongs     the experience's top songs (apis.roblox.com music-discovery), loaded when scrolled into view
//  games.allAges      "In review for all ages" under the title, for experiences you can manage
// Differences from RoGold: its own badge app and tab system are not ported; ROXTRA keeps Roblox's list and tabs and adds to them.
import { rbx } from "../shared/api";
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings } from "../shared/settingsCore";
import { viewerId } from "../shared/session";
import { canManage } from "../shared/gameOverview";
import { hiddenBadges, orderTabs, songTime, type HiddenBadge } from "../shared/gameMore";
import { gameContext, gameTab, type GameContext } from "./gameTab";

const CSS = `
.rx-thumb-sm #game-details-carousel-container{width:480px!important;height:270px!important;flex:none}
.rx-thumb-sm .game-main-content{min-height:0}.rx-thumb-sm .game-main-content>.game-calls-to-action{flex:1;min-width:0}
.rx-thumb-sm .game-main-content>.game-calls-to-action>*{width:auto;max-width:100%}
#horizontal-tabs.rx-tabs-dnd>li{cursor:grab}#horizontal-tabs.rx-tabs-dnd>li.rx-drag{opacity:.45}
#horizontal-tabs.rx-tabs-dnd>li.rx-over{box-shadow:inset 3px 0 0 var(--rx-emph)}
.rx-btab-on #about .game-badges-list,.rx-btab-on #about #rx-hb{display:none}
.tab-content.rx-btab>#about{display:block!important}
.tab-content.rx-btab>#about .game-about-tab-container>:not(.game-badges-list):not(#rx-hb){display:none!important}
.tab-content.rx-btab>#about .game-badges-list,.tab-content.rx-btab>#about #rx-hb{display:block!important}
#rx-hb{margin:8px 0 16px}#rx-hb .rx-hb-msg{color:var(--rx-text-muted);font-size:13px;margin:6px 0}
#rx-hb button,.rx-gm-btn{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 12px;cursor:pointer}
#rx-hb button:hover{border-color:var(--rx-emph)}#rx-hb button:disabled{opacity:.5;cursor:default}
#rx-hb .rx-hb-row{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--rx-line)}
#rx-hb .rx-hb-row img,#rx-hb .rx-hb-row .ph{width:64px;height:64px;border-radius:50%;background:var(--rx-surface-3);flex:none}
#rx-hb .rx-hb-row b{display:block;color:var(--rx-text-strong)}#rx-hb .rx-hb-row small{color:var(--rx-text-muted)}
#rx-songs{margin:24px 0 8px}#rx-songs h2{margin:0 0 10px;font:700 20px/1.2 var(--rx-font);color:var(--rx-text-strong)}
#rx-songs .rx-songs-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px}
#rx-songs a{display:flex;gap:10px;align-items:center;padding:8px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:inherit;text-decoration:none!important;min-width:0;transition:background-color var(--rx-dur-1) var(--rx-ease)}
#rx-songs a:hover{background:var(--rx-hover)}
#rx-songs .rx-art{width:48px;height:48px;border-radius:var(--rx-r2);background:var(--rx-surface-3);flex:none;overflow:hidden}#rx-songs .rx-art img{width:100%;height:100%;object-fit:cover;display:block}
#rx-songs .rx-tx{flex:1;min-width:0}#rx-songs b,#rx-songs small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-songs b{color:var(--rx-text-strong);font-weight:600}#rx-songs small{color:var(--rx-text-muted);font-size:12px}
#rx-songs .rx-dur{color:var(--rx-text-muted);font-size:12px;font-variant-numeric:tabular-nums}
#rx-allages{display:inline-flex;align-items:center;gap:6px;margin:6px 0 0;padding:3px 10px;border-radius:var(--rx-pill);font:600 12px var(--rx-font);color:var(--rx-warn);background:var(--rx-warn-soft)}`;

type S = Record<string, unknown>;
const TAB_KEY = "rx.gameTabOrder";
const iconMap = async (url: string) => {
  const r = await rbx<{ data?: { targetId: number; imageUrl?: string | null }[] }>(url, { ttl: 600_000 }).catch(() => null);
  return new Map((r?.data ?? []).map((d) => [d.targetId, d.imageUrl ?? ""]));
};
const img = (src?: string) => (src ? h("img", { src, alt: "", loading: "lazy" }) : h("div", { class: "ph" }));

// ── organizable tabs ──
async function setupTabOrder() {
  const ul = await waitFor<HTMLElement>("#horizontal-tabs", 20000);
  if (!ul) return;
  let saved: string[] = [];
  try { saved = JSON.parse(localStorage.getItem(TAB_KEY) ?? "[]") as string[]; } catch { /* ignore */ }
  ul.classList.add("rx-tabs-dnd");
  ul.style.display = "flex";
  const items = () => [...ul.children].filter((x): x is HTMLElement => x instanceof HTMLElement && !!x.id);
  const apply = () => {
    const ids = orderTabs(items().map((li) => li.id), saved);
    items().forEach((li) => { li.style.order = String(ids.indexOf(li.id)); li.draggable = true; });
  };
  let dragged: HTMLElement | null = null;
  ul.addEventListener("dragstart", (e) => { dragged = (e.target as Element).closest?.("li") as HTMLElement | null; dragged?.classList.add("rx-drag"); e.dataTransfer?.setData("text/plain", dragged?.id ?? ""); });
  ul.addEventListener("dragover", (e) => {
    const li = (e.target as Element).closest?.("li");
    if (!dragged || !li || li === dragged) return;
    e.preventDefault();
    ul.querySelectorAll(".rx-over").forEach((x) => x.classList.remove("rx-over"));
    li.classList.add("rx-over");
  });
  ul.addEventListener("drop", (e) => {
    const li = (e.target as Element).closest?.("li") as HTMLElement | null;
    if (!dragged || !li || li === dragged) return;
    e.preventDefault();
    const ids = orderTabs(items().map((x) => x.id), saved).filter((id) => id !== dragged!.id);
    ids.splice(ids.indexOf(li.id), 0, dragged.id); // dropped on a tab = goes before it
    saved = ids;
    try { localStorage.setItem(TAB_KEY, JSON.stringify(saved)); } catch { /* ignore */ }
    apply();
  });
  ul.addEventListener("dragend", () => { dragged?.classList.remove("rx-drag"); dragged = null; ul.querySelectorAll(".rx-over").forEach((x) => x.classList.remove("rx-over")); });
  apply();
  // Roxtra's own tabs (Subplaces, Store tools) arrive later: one childList observer on this <ul> only
  new MutationObserver(apply).observe(ul, { childList: true });
}

// ── badges in their own tab ──
async function setupBadgeTab() {
  const list = await waitFor<HTMLElement>(".game-badges-list", 12000);
  const content = document.querySelector<HTMLElement>(".tab-content.rbx-tab-content");
  if (!list || !content) return;
  document.body.classList.add("rx-btab-on");
  const off = () => content.classList.remove("rx-btab");
  await gameTab("rx-badges", "Badges", "#!/badges", async () => { content.classList.add("rx-btab"); });
  document.getElementById("horizontal-tabs")?.addEventListener("click", (e) => { if (!(e.target as Element).closest("#tab-rx-badges")) off(); });
  window.addEventListener("hashchange", () => { if (location.hash !== "#!/badges") off(); });
}

// ── hidden badges you earned ──
async function setupHiddenBadges(ctx: GameContext) {
  const list = await waitFor<HTMLElement>(".game-badges-list", 12000);
  const uid = await viewerId();
  if (!list || !uid || document.getElementById("rx-hb")) return;
  const msg = h("div", { class: "rx-hb-msg", "aria-live": "polite" });
  const out = h("div");
  const btn = h("button", { type: "button", title: "Looks through your own badges (up to 15 pages of 100) for ones from this experience that its badge list no longer shows" }, "Find hidden badges I earned");
  const box = h("section", { id: "rx-hb", "aria-label": "Hidden badges" }, btn, msg, out);
  list.after(box);
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    msg.textContent = "Looking through your badges…";
    try {
      const places = new Set<number>([ctx.placeId, ctx.rootPlaceId]);
      const pl = await rbx<{ data?: { id: number }[] }>(`https://develop.roblox.com/v2/universes/${ctx.universeId}/places?limit=100`, { ttl: 300_000 }).catch(() => null);
      for (const p of pl?.data ?? []) places.add(p.id);
      const listed: unknown[] = [];
      let cursor = "";
      for (let i = 0; i < 10; i++) { // same URL and pages as the badge sort, so api.ts serves both
        const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(`https://badges.roblox.com/v1/universes/${ctx.universeId}/badges?limit=100&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 300_000 });
        listed.push(...(r.data ?? [])); cursor = r.nextPageCursor ?? ""; if (!cursor) break;
      }
      const mine: unknown[] = [];
      cursor = "";
      for (let i = 0; i < 15; i++) {
        if (i) await new Promise((r) => setTimeout(r, 150));
        const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(`https://badges.roblox.com/v1/users/${uid}/badges?limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, ttl: 300_000 });
        mine.push(...(r.data ?? [])); cursor = r.nextPageCursor ?? ""; if (!cursor) break;
        msg.textContent = `Looking through your badges… ${mine.length}`;
      }
      const found: HiddenBadge[] = hiddenBadges(mine, listed, places);
      if (!found.length) { msg.textContent = `None found in your ${mine.length.toLocaleString()} most recent badges${cursor ? " (stopped at 1,500)" : ""}.`; return; }
      const dates = new Map<number, string>();
      for (let i = 0; i < found.length; i += 100) {
        const r = await rbx<{ data?: { badgeId: number; awardedDate: string }[] }>(`https://badges.roblox.com/v1/users/${uid}/badges/awarded-dates?badgeIds=${found.slice(i, i + 100).map((b) => b.id).join(",")}`, { private: true, ttl: 300_000 }).catch(() => null);
        for (const d of r?.data ?? []) dates.set(d.badgeId, d.awardedDate);
      }
      const icons = await iconMap(`https://thumbnails.roblox.com/v1/badges/icons?badgeIds=${found.slice(0, 100).map((b) => b.id).join(",")}&size=150x150&format=Webp&isCircular=false`);
      msg.textContent = `${found.length} hidden badge${found.length === 1 ? "" : "s"} you earned here:`;
      out.replaceChildren(...found.map((b) => {
        const d = dates.get(b.id);
        return h("a", { class: "rx-hb-row", href: `https://www.roblox.com/badges/${b.id}`, style: { color: "inherit", textDecoration: "none" } }, img(icons.get(b.id)),
          h("div", null, h("b", null, b.name), h("small", null, [b.enabled ? "No longer listed by the experience" : "Disabled by the experience", d ? `You earned it ${new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}` : ""].filter(Boolean).join(" · "))));
      }));
    } catch { msg.textContent = "Couldn't look through your badges. Try again later."; }
    finally { btn.disabled = false; }
  });
}

// ── top songs ──
async function setupSongs(ctx: GameContext) {
  const pane = await waitFor<HTMLElement>(".tab-content.rbx-tab-content > #about", 15000);
  if (!pane || document.getElementById("rx-songs")) return;
  const box = h("section", { id: "rx-songs", "aria-label": "Top songs" });
  const ovm = document.getElementById("rx-ovm");
  ovm ? ovm.before(box) : pane.append(box);
  const io = new IntersectionObserver(async (es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    const r = await rbx<{ songs?: { assetId: number; title?: string; artist?: string; duration?: number; albumArtAssetId?: number }[] }>(
      `https://apis.roblox.com/music-discovery/v1/experience-songs?universeId=${ctx.universeId}&limit=6`, { ttl: 600_000, retry429: false }).catch(() => null);
    const songs = (r?.songs ?? []).filter((s) => Number.isFinite(s?.assetId)).slice(0, 6);
    if (!songs.length) { box.remove(); return; }
    const arts = songs.map((s) => s.albumArtAssetId).filter((x): x is number => !!x);
    const icons = arts.length ? await iconMap(`https://thumbnails.roblox.com/v1/assets?assetIds=${arts.join(",")}&size=150x150&format=Webp&isCircular=false`) : new Map<number, string>();
    box.append(h("h2", null, "Top songs"), h("div", { class: "rx-songs-row" }, songs.map((s) =>
      h("a", { href: `https://www.roblox.com/music/${s.assetId}`, title: [s.title, s.artist].filter(Boolean).join(" · ") },
        h("div", { class: "rx-art" }, s.albumArtAssetId && icons.get(s.albumArtAssetId) ? h("img", { src: icons.get(s.albumArtAssetId)!, alt: "", loading: "lazy" }) : null),
        h("div", { class: "rx-tx" }, h("b", null, s.title || `Track ${s.assetId}`), h("small", null, s.artist || "")),
        s.duration ? h("span", { class: "rx-dur" }, songTime(s.duration)) : null))));
  }, { rootMargin: "200px" });
  io.observe(box);
}

// ── all-ages review notice (managers only) ──
async function setupAllAges(ctx: GameContext) {
  if (!await viewerId()) return;
  const perm = await rbx<unknown>(`https://develop.roblox.com/v1/universes/multiget/permissions?ids=${ctx.universeId}`, { private: true, ttl: 600_000, retry429: false }).catch(() => null);
  if (!canManage(perm, ctx.universeId)) return;
  // a read sent as POST (Roblox's batch shape); api.ts adds the CSRF token
  const r = await rbx<{ universeEligibilities?: Record<string, { underReview?: boolean }> }>("https://apis.roblox.com/core-content/v1/universe-eligibility/batch",
    { method: "POST", body: { universeIds: [ctx.universeId] }, private: true, ttl: 600_000, retry429: false }).catch(() => null);
  if (r?.universeEligibilities?.[String(ctx.universeId)]?.underReview !== true) return;
  const host = await waitFor<HTMLElement>(".game-title-container", 15000);
  if (!host || document.getElementById("rx-allages")) return;
  host.querySelector(".game-creator")?.after(h("div", { id: "rx-allages", role: "note", title: "Roblox is reviewing this experience for all-ages eligibility. Only people who manage it see this." }, "In review for all ages"));
}

void (async () => {
  const s: S = await loadSettings();
  const on = (k: string) => s[k] === true;
  const badges = s["games.badges"] !== false;
  injectStyle("rx-gm-css", CSS);
  if (on("games.smallThumb")) document.body.classList.add("rx-thumb-sm");
  if (on("games.tabOrder")) void setupTabOrder();
  const ctx = await gameContext();
  if (!ctx) return;
  if (badges && on("games.badgeTab")) void setupBadgeTab();
  if (badges && on("games.hiddenBadges")) void setupHiddenBadges(ctx);
  if (on("games.topSongs")) void setupSongs(ctx);
  if (on("games.allAges")) void setupAllAges(ctx);
})();
