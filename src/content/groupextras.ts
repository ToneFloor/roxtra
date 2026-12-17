// Adapted from RoValra (GPL-3.0) features/groups/{createDate,placevisits,groupFundsPill,hiddenGroupGames,Antibots,bulkLeave}.js and features/profile/grouprole.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Group tools on /communities/<id> and /groups/<id> pages (created date, place visits, funds pill, hidden games,
// member check) and on the communities list (bulk leave). Everything is lazy: the pills do a handful of cached requests,
// the overlays fetch only after a click. Bulk leave is the only state-changing call: default OFF, exact-list confirm, one
// request at a time with a delay and 429 backoff.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, closeAnimated } from "../shared/dom";
import { icon } from "../shared/icons";
import { ApiError, rbx } from "../shared/api";
import { freshViewerId, viewerId } from "../shared/session";
import { readMine, writeMine } from "../shared/userData";
import { grayGrid } from "../shared/bots";
import { runBulkUnfriend as runSequential } from "../shared/friends";
import {
  baseRoleIds, canSeeFunds, dHash, fmtDate, groupIdFromPath, hiddenOnly, isGroupListPath, leaveCandidates, likeRatio,
  resolveLeave, scoreMembers, similarClusters, sortGames, totalVisits,
  type FlaggedMember, type GameSort, type GameStats, type GroupGame, type GroupMember, type LeaveCandidate, type Membership, type RoleRow,
} from "../shared/groupextras";
import {
  K_ORG, MAX_NAME, addFolder, emptyOrg, layoutOf, newFolderId, normalizeOrg, parsePending, placeFolder, placeItem, removeFolder, renameFolder, toggleFolder,
  type Org, type Pending, type Row,
} from "../shared/groupfolders";

const CSS = `
.rx-gx-pill{border:0;color:inherit;text-decoration:none}
.profile-insights-container:has(.rx-gx-pill){flex-wrap:wrap}
.rx-gx-btn{cursor:pointer;border:1px solid var(--rx-line);background:var(--rx-surface-2);color:var(--rx-text);border-radius:var(--rx-r2);padding:6px 12px;font:600 13px var(--rx-font)}
.rx-gx-btn:hover{background:var(--rx-surface-3)}
.rx-gx-btn.rx-danger{background:var(--rx-neg);border-color:transparent;color:var(--rx-on-neg)}
.rx-gx-btn[disabled]{opacity:.45;cursor:default}
.rx-gx-back{position:fixed;inset:0;z-index:100000;background:var(--rx-scrim);display:flex;align-items:center;justify-content:center;font:13px var(--rx-font);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-gx-modal{width:min(900px,calc(100vw - 24px));max-height:88vh;display:flex;flex-direction:column;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
.rx-gx-modal *{box-sizing:border-box}
.rx-gx-head{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--rx-line)}
.rx-gx-head h3{margin:0;font-size:16px;color:var(--rx-text-strong)}
.rx-gx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:22px;line-height:1}
.rx-gx-body{padding:12px 16px;overflow:auto}
.rx-gx-bar2{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
.rx-gx-modal select,.rx-gx-modal input[type=text]{font:inherit;padding:4px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit}
.rx-gx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.rx-gx-card{display:block;border-radius:var(--rx-r2);overflow:hidden;background:var(--rx-surface-2);text-decoration:none;color:inherit;border:1px solid var(--rx-line)}
.rx-gx-card img{width:100%;aspect-ratio:1;object-fit:cover;background:var(--rx-surface-3);display:block}
.rx-gx-card div{padding:6px 8px}
.rx-gx-card b{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-gx-sub{font-size:12px;color:var(--rx-text-muted)}
.rx-gx-row{display:flex;align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--rx-line)}
.rx-gx-row img{width:44px;height:44px;border-radius:50%;background:var(--rx-surface-3);flex:none}
.rx-gx-row a{color:var(--rx-link);font-weight:700;text-decoration:none}
.rx-gx-score{margin-left:auto;border-radius:99px;padding:2px 10px;font-weight:700;color:#fff;white-space:nowrap}
.rx-gx-msg{padding:10px 0;opacity:.85}
.rx-gx-confirm{border:2px solid var(--rx-neg);border-radius:var(--rx-r2);padding:10px;margin:8px 0}
.rx-gx-confirm ul{margin:6px 0;padding-left:18px;max-height:34vh;overflow:auto}
[data-rx-flex]{display:flex!important;flex-direction:column}
.rx-gx-folder,.rx-gx-add{cursor:pointer;align-items:center;user-select:none}
.rx-gx-folder .rx-gx-fname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.rx-gx-folder .rx-gx-chev{flex:none;width:0;height:0;border:5px solid transparent;border-right-width:0;border-left-color:currentColor;margin:0 8px 0 4px;transition:transform var(--rx-dur-1) var(--rx-ease)}
.rx-gx-folder[data-open] .rx-gx-chev{transform:rotate(90deg)}
.rx-gx-folder .rx-gx-count{margin:0 6px}
.rx-gx-x2{visibility:hidden;border:0;background:none;color:inherit;cursor:pointer;font-size:18px;line-height:1;padding:4px 8px;opacity:.7}
.rx-gx-folder:hover .rx-gx-x2{visibility:visible}
.rx-gx-add .rx-gx-fname{flex:1;font-size:13px}
.rx-gx-edit{width:100%;font:inherit;padding:2px 6px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit}
/* members: the row itself (the .groups-list-item anchor) is moved with a margin, which no padding utility of Roblox's can undo; the line shows membership at a glance */
.groups-list-item[data-rx-fold]{margin-left:18px!important;border-left:2px solid var(--rx-line)}
.rx-gx-pend.groups-list-heading{margin-top:16px;border-top:1px solid var(--rx-line);padding-top:12px}
[data-rx-drop=before]{box-shadow:inset 0 2px 0 var(--rx-primary)}
[data-rx-drop=after]{box-shadow:inset 0 -2px 0 var(--rx-primary)}
[data-rx-drop=into]{box-shadow:inset 0 0 0 2px var(--rx-primary)}
#rx-gx-leave{position:fixed;right:16px;bottom:16px;z-index:9999}
#rx-gx-leave .rx-gx-btn{border-radius:99px;padding:9px 16px;background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary);box-shadow:var(--rx-shadow-2)}
`;

const GROUPS_API = "https://groups.roblox.com/v1";
const GAMES_API = "https://games.roblox.com";
const THUMBS = "https://thumbnails.roblox.com/v1";
// Roblox's own insight-pill classes, so Roxtra's pills look and hover like "Members" and "Developer Rank".
const PILL = "flex items-center bg-surface-300 radius-circle text-caption-medium padding-x-medium padding-y-xsmall rx-gx-pill";
const PILL_BTN = `${PILL} cursor-pointer profile-insight-pill-button`;
const idsParam = (xs: number[]) => xs.join(",");
const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

// ── API (reads go through the shared cached client) ─────────────────────────────
const getCreated = (gid: number) =>
  rbx<{ data: { id: number; created?: string }[] }>(`https://groups.roblox.com/v2/groups?groupIds=${gid}`, { ttl: 600_000 }).then((r) => r.data?.[0]?.created);
const getGamesPage = (gid: number, filter: 1 | 2, cursor = "") =>
  rbx<{ data: GroupGame[]; nextPageCursor: string | null }>(
    `${GAMES_API}/v2/groups/${gid}/gamesV2?accessFilter=${filter}&limit=50&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 120_000 });
/** Every game of a group for one access filter (RoValra's constants: 1 = all, 2 = public). Capped so a huge group stays cheap. */
async function getAllGames(gid: number, filter: 1 | 2, maxPages: number, onPage?: (n: number) => void): Promise<{ games: GroupGame[]; capped: boolean }> {
  const games: GroupGame[] = [];
  let cursor = "";
  for (let p = 0; p < maxPages; p++) {
    const r = await getGamesPage(gid, filter, cursor);
    games.push(...(r.data ?? []));
    onPage?.(games.length);
    if (!r.nextPageCursor) return { games, capped: false };
    cursor = r.nextPageCursor;
  }
  return { games, capped: true };
}
const getMembership = (gid: number) =>
  rbx<Membership>(`${GROUPS_API}/groups/${gid}/membership`, { private: true, ttl: 120_000 });

// ── Pills on the group header ─────────────────────────────────────────────────
function pill(text: string, title?: string, href?: string, cls = ""): HTMLElement {
  return h(href ? "a" : "span", { class: `${href ? PILL_BTN : PILL} ${cls}`.trim(), title, href }, text);
}

const addCreated = (gid: number) => once("created" + gid, () => addCreated1(gid));
async function addCreated1(gid: number) {
  const owner = await waitFor<HTMLElement>(".profile-header-details-owner-name");
  if (!owner || groupIdFromPath(location.pathname) !== gid || document.querySelector(".rx-gx-created")) return;
  const date = fmtDate(await getCreated(gid).catch(() => undefined));
  if (!date || groupIdFromPath(location.pathname) !== gid || document.querySelector(".rx-gx-created")) return;
  owner.insertAdjacentElement("afterend", h("div", { class: "rx-gx-created text-caption-medium content-muted" }, `Created ${date}`));
}

/** One run per helper at a time: Roblox's re-renders and the timed repaints can call a helper again while its first run is still waiting. */
const running = new Set<string>();
async function once(name: string, run: () => Promise<void>) {
  if (running.has(name)) return;
  running.add(name);
  try { await run(); } finally { running.delete(name); }
}
/** Resolves when `el` is on screen (right away without IntersectionObserver). A hidden tab waits until it is shown. */
function onScreen(el: Element): Promise<void> {
  if (typeof IntersectionObserver === "undefined") return Promise.resolve();
  return new Promise((resolve) => {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); resolve(); } });
    io.observe(el);
  });
}

const insightsBox = () => document.querySelector<HTMLElement>(".profile-insights-container") ?? waitFor<HTMLElement>(".profile-insights-container", 5000);

const addVisits = (gid: number) => once("visits" + gid, () => addVisits1(gid));
async function addVisits1(gid: number) {
  if (document.querySelector(".rx-gx-visits")) return;
  try {
    // Up to 10 requests (500 games): wait until the pill row is on screen before spending them.
    const box0 = await insightsBox();
    if (!box0) return;
    await onScreen(box0);
    if (document.querySelector(".rx-gx-visits") || groupIdFromPath(location.pathname) !== gid) return;
    const { games, capped } = await getAllGames(gid, 2, 10);
    const box = await insightsBox();
    if (!box || document.querySelector(".rx-gx-visits") || groupIdFromPath(location.pathname) !== gid) return;
    const v = totalVisits(games);
    const p = pill(`${v.toLocaleString("en-US")}${capped ? "+" : ""} Place Visits`,
      "Total visits across the public games of this community" + (capped ? " (first 500 games)" : ""), undefined, "rx-gx-visits");
    box.insertBefore(p, box.children[1] ?? null);
  } catch { /* rate limited or blocked: no pill */ }
}

const addFunds = (gid: number) => once("funds" + gid, () => addFunds1(gid));
async function addFunds1(gid: number) {
  const m = await getMembership(gid).catch(() => null);
  if (!m || groupIdFromPath(location.pathname) !== gid || !canSeeFunds(m) || document.querySelector(".rx-gx-funds")) return;
  const [cur, vis] = await Promise.all([
    rbx<{ robux?: number }>(`https://economy.roblox.com/v1/groups/${gid}/currency`, { private: true, ttl: 60_000 }).catch(() => null),
    rbx<{ areGroupFundsVisible?: boolean }>(`${GROUPS_API}/groups/${gid}/settings`, { private: true, ttl: 120_000 }).catch(() => null),
  ]);
  const box = await insightsBox();   // Roblox re-renders this row once membership loads, so look it up now instead of keeping an old element
  if (groupIdFromPath(location.pathname) !== gid || !cur || !Number.isFinite(cur.robux) || !box || document.querySelector(".rx-gx-funds")) return;
  const isPublic = typeof vis?.areGroupFundsVisible === "boolean" ? vis.areGroupFundsVisible : null;
  const tip = isPublic === true ? "Community funds (visible to all members)" : isPublic === false ? "Community funds (hidden from regular members, you can see them through your role)" : "Community funds (you can see them through your role)";
  box.append(pill(`R$ ${cur.robux!.toLocaleString("en-US")}${isPublic === false ? " (private)" : ""}`, tip, `/communities/configure?id=${gid}#!/revenue/summary`, "rx-gx-funds"));
}

// ── Overlay shell ───────────────────────────────────────────────────────────
function openOverlay(title: string, body: HTMLElement, onClose?: () => void): () => void {
  const back = h("div", { class: "rx-gx-back" });
  const close = () => { document.removeEventListener("keydown", onKey); closeAnimated(back, { remove: true, backdrop: true }); onClose?.(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  back.addEventListener("mousedown", (e) => { if (e.target === back) close(); });
  back.append(h("div", { class: "rx-gx-modal", role: "dialog", "aria-label": title },
    h("div", { class: "rx-gx-head" }, h("h3", null, title), h("button", { class: "rx-gx-x", title: "Close", onclick: close }, icon("close", 18))),
    body));
  document.body.append(back);
  return close;
}

// ── Hidden games ────────────────────────────────────────────────────────────
const PAGE = 48;
function openHiddenGames(gid: number) {
  const body = h("div", { class: "rx-gx-body" });
  let alive = true;
  openOverlay("Hidden community games", body, () => { alive = false; });
  const msg = h("div", { class: "rx-gx-msg" }, "Loading games…");
  body.append(msg);

  void (async () => {
    try {
      const [all, pub] = await Promise.all([
        getAllGames(gid, 1, 20, (n) => { if (alive) msg.textContent = `Loading games… ${n}`; }),
        getAllGames(gid, 2, 20),
      ]);
      if (!alive) return;
      const hidden = hiddenOnly(all.games, pub.games);
      render(all.games, hidden, all.capped || pub.capped);
    } catch (e) {
      msg.textContent = e instanceof ApiError && e.status === 429 ? "Roblox is rate limiting this right now. Try again in a minute." : "Could not load this community's games.";
    }
  })();

  function render(all: GroupGame[], hidden: GroupGame[], capped: boolean) {
    const st = { showAll: false, sort: "updated" as GameSort, desc: true, shown: PAGE };
    const stats = new Map<number, GameStats>();
    const icons = new Map<number, string | null>();
    const grid = h("div", { class: "rx-gx-grid" });
    const more = h("button", { class: "rx-gx-btn", onclick: () => { st.shown += PAGE; void draw(); } }, "Show more");
    const info = h("div", { class: "rx-gx-sub", style: { margin: "0 0 8px" } });
    const sortSel = h("select", { onchange: () => { st.sort = sortSel.value as GameSort; st.shown = PAGE; void draw(); } },
      ...([["updated", "Recently updated"], ["name", "Name"], ["visits", "Visits"], ["ratio", "Like ratio"], ["likes", "Likes"], ["players", "Players now"]] as const)
        .map(([v, t]) => h("option", { value: v }, t)));
    const ordSel = h("select", { onchange: () => { st.desc = ordSel.value === "desc"; st.shown = PAGE; void draw(); } },
      h("option", { value: "desc" }, "Descending"), h("option", { value: "asc" }, "Ascending"));
    const allBox = h("input", { type: "checkbox", onchange: () => { st.showAll = allBox.checked; st.shown = PAGE; void draw(); } });
    body.replaceChildren(
      h("div", { class: "rx-gx-bar2" }, h("label", null, "Sort ", sortSel), ordSel, h("label", null, allBox, " Show all games, not just hidden")),
      info, grid, h("div", { style: { textAlign: "center", marginTop: "10px" } }, more));

    async function loadStats(games: GroupGame[]) {
      const need = games.filter((g) => !stats.has(g.id));
      for (const c of chunk(need, 50)) {
        const ids = idsParam(c.map((g) => g.id));
        const [votes, info2] = await Promise.all([
          rbx<{ data: { id: number; upVotes: number; downVotes: number }[] }>(`${GAMES_API}/v1/games/votes?universeIds=${ids}`, { ttl: 120_000 }).catch(() => ({ data: [] })),
          rbx<{ data: { id: number; playing?: number; updated?: string }[] }>(`${GAMES_API}/v1/games?universeIds=${ids}`, { ttl: 120_000 }).catch(() => ({ data: [] })),
        ]);
        const v = new Map(votes.data.map((x) => [x.id, x])), i = new Map(info2.data.map((x) => [x.id, x]));
        for (const g of c) stats.set(g.id, { up: v.get(g.id)?.upVotes ?? 0, down: v.get(g.id)?.downVotes ?? 0, playing: i.get(g.id)?.playing ?? 0, updated: i.get(g.id)?.updated ?? g.updated ?? "" });
      }
    }
    async function loadIcons(games: GroupGame[]) {
      const need = games.filter((g) => !icons.has(g.id));
      for (const c of chunk(need, 50)) {
        const r = await rbx<{ data: { targetId: number; imageUrl: string | null }[] }>(
          `${THUMBS}/games/icons?universeIds=${idsParam(c.map((g) => g.id))}&size=150x150&format=Webp&returnPolicy=PlaceHolder`, { ttl: 300_000 }).catch(() => ({ data: [] }));
        const m = new Map(r.data.map((x) => [x.targetId, x.imageUrl]));
        for (const g of c) icons.set(g.id, m.get(g.id) ?? null);
      }
    }
    let token = 0;
    async function draw() {
      const my = ++token;
      const source = st.showAll ? all : hidden;
      if (!source.length) {
        grid.replaceChildren(); more.style.display = "none";
        info.textContent = st.showAll ? "This community has no games." : "No hidden games found. Every game of this community is publicly visible.";
        return;
      }
      info.textContent = `${source.length} ${st.showAll ? "games" : "hidden games"}${capped ? " (first 1000 only)" : ""}. Hidden = listed for the community but not in its public list.`;
      if (st.sort === "ratio" || st.sort === "likes" || st.sort === "players") await loadStats(source);
      if (my !== token || !alive) return;
      const sorted = sortGames(source, stats, st.sort, st.desc);
      const part = sorted.slice(0, st.shown);
      await loadIcons(part);
      if (my !== token || !alive) return;
      more.style.display = sorted.length > st.shown ? "" : "none";
      grid.replaceChildren(...part.map((g) => {
        const s = stats.get(g.id);
        const url = g.rootPlace?.id ? `/games/${g.rootPlace.id}` : undefined;
        const img = icons.get(g.id);
        return h(url ? "a" : "div", { class: "rx-gx-card", href: url, target: url ? "_blank" : undefined, rel: url ? "noopener" : undefined },
          img ? h("img", { src: img, alt: "", loading: "lazy" }) : h("img", { alt: "" }),
          h("div", null, h("b", { title: g.name }, g.name),
            h("span", { class: "rx-gx-sub" }, `${(Number(g.placeVisits) || 0).toLocaleString("en-US")} visits${s ? ` · ${likeRatio(s)}% liked` : ""}`)));
      }));
    }
    void draw();
  }
}

// ── Member check (read-only flagging) ──────────────────────────────────────────
type Page<T> = { data: T[]; nextPageCursor: string | null };
/** 9x8 greyscale grid of a headshot, or null if the image cannot be read (CORS or load error). Shared loader: shared/bots.ts. */
const headshotGray = (url: string) => grayGrid(url, 9, 8);

function openMemberCheck(gid: number) {
  let alive = true;
  const body = h("div", { class: "rx-gx-body" });
  openOverlay("Check members for bots", body, () => { alive = false; });
  const status = h("div", { class: "rx-gx-msg" });
  const results = h("div", null);
  const sizeSel = h("select", null, ...[100, 300, 500].map((n) => h("option", { value: n, selected: n === 300 }, `Newest ${n} members`)));
  const go = h("button", { class: "rx-gx-btn", onclick: () => void scan(Number(sizeSel.value)) }, "Scan");
  body.append(
    h("div", { class: "rx-gx-sub", style: { marginBottom: "8px" } },
      "Looks at members with the community's entry-level role and flags repeated display names and near-identical avatar headshots. A flag is a hint, not proof. Read-only: nothing is banned, kicked or changed."),
    h("div", { class: "rx-gx-bar2" }, sizeSel, go), status, results);

  async function scan(limit: number) {
    go.setAttribute("disabled", ""); results.replaceChildren();
    try {
      status.textContent = "Reading roles…";
      const roles = await rbx<{ roles: { id: number; rank: number }[] }>(`${GROUPS_API}/groups/${gid}/roles`, { ttl: 300_000 });
      const base = baseRoleIds(roles.roles ?? []);
      const members: GroupMember[] = [];
      let cursor = "", seen = 0;
      for (let p = 0; p < Math.ceil(limit / 100) && alive; p++) {
        const r = await rbx<Page<GroupMember>>(`${GROUPS_API}/groups/${gid}/users?limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 120_000 });
        seen += r.data.length;
        members.push(...r.data.filter((m) => base.has(m.role?.id)));
        status.textContent = `Reading members… ${seen}`;
        if (!r.nextPageCursor) break;
        cursor = r.nextPageCursor;
      }
      if (!alive) return;
      const heads = new Map<number, string>();
      for (const c of chunk(members.map((m) => m.user.userId), 100)) {
        const t = await rbx<{ data: { targetId: number; state: string; imageUrl: string | null }[] }>(
          `${THUMBS}/users/avatar-headshot?userIds=${idsParam(c)}&size=48x48&format=Png`, { ttl: 300_000 }).catch(() => ({ data: [] }));
        for (const x of t.data) if (x.state === "Completed" && x.imageUrl) heads.set(x.targetId, x.imageUrl);
        if (!alive) return;
      }
      const hashes: { id: number; hash: string | null }[] = [];
      const queue = members.map((m) => m.user.userId);
      let done = 0;
      await Promise.all(Array.from({ length: 6 }, async () => {
        for (let id = queue.shift(); id !== undefined && alive; id = queue.shift()) {
          const url = heads.get(id);
          const g = url ? await headshotGray(url) : null;
          hashes.push({ id, hash: g ? dHash(g) : null });
          status.textContent = `Comparing avatars… ${++done}/${members.length}`;
        }
      }));
      if (!alive) return;
      const flagged = scoreMembers(members, similarClusters(hashes));
      status.textContent = `Scanned ${seen} newest members, ${members.length} with the default role. ${flagged.length ? `${flagged.length} look suspicious.` : "Nothing suspicious found."}`;
      results.replaceChildren(...flagged.map((m) => flagRow(m, heads.get(m.user.userId))));
    } catch (e) {
      status.textContent = e instanceof ApiError && e.status === 429 ? "Roblox is rate limiting this right now. Try again in a minute." : "Could not read this community's members.";
    } finally { go.removeAttribute("disabled"); }
  }
}
function flagRow(m: FlaggedMember, img?: string): HTMLElement {
  const style = m.score >= 85 ? { background: "var(--rx-neg)" } : m.score >= 60 ? { background: "var(--rx-warn)" } : { background: "var(--rx-surface-3)", color: "var(--rx-text)" };
  const why = [m.nameCount > 1 ? `display name used by ${m.nameCount} members` : "", m.avatarGroup > 1 ? `avatar near-identical to ${m.avatarGroup - 1} other${m.avatarGroup > 2 ? "s" : ""}` : ""].filter(Boolean).join("; ");
  return h("div", { class: "rx-gx-row", "data-uid": m.user.userId },
    h("img", { src: img, alt: "" }),
    h("div", null, h("a", { href: `/users/${m.user.userId}/profile`, target: "_blank", rel: "noopener" }, m.user.displayName), h("div", { class: "rx-gx-sub" }, `@${m.user.username} · ${why}`)),
    h("span", { class: "rx-gx-score", style, title: "Suspicion score, 0-100" }, `Score ${m.score}`));
}

// ── Group page entry ────────────────────────────────────────────────────────────
function groupPage(gid: number, s: Settings) {
  injectStyle("roxtra-groupextras", CSS);
  const wantVisits = !!s["groups.placeVisits"], wantFunds = !!s["groups.fundsPill"];
  const wantHidden = !!s["groups.hiddenGames"], wantCheck = !!s["groups.memberCheck"];

  // The two actions sit at the end of Roblox's pill row, as pill buttons like its own "Members" button.
  const ensureButtons = () => once("buttons" + gid, ensureButtons1);
  async function ensureButtons1() {
    const box = await insightsBox();
    if (!box || groupIdFromPath(location.pathname) !== gid) return;
    if (wantHidden && !box.querySelector(".rx-gx-hidden")) box.append(h("button", { type: "button", class: `${PILL_BTN} rx-gx-hidden`, title: "Games of this community that are not in its public list", onclick: () => groupIdFromPath(location.pathname) === gid && openHiddenGames(gid) }, "Hidden games"));
    if (wantCheck && !box.querySelector(".rx-gx-check")) box.append(h("button", { type: "button", class: `${PILL_BTN} rx-gx-check`, title: "Scan the newest members for likely bots (read-only)", onclick: () => groupIdFromPath(location.pathname) === gid && openMemberCheck(gid) }, "Check members"));
  }
  // Every step is idempotent (checks for its own element, data comes from the request cache).
  const paint = () => {
    if (groupIdFromPath(location.pathname) !== gid) return;
    if (s["groups.createdDate"]) void addCreated(gid);
    if (wantVisits) void addVisits(gid);
    if (wantFunds) void addFunds(gid);
    if (wantHidden || wantCheck) void ensureButtons();
  };
  paint();
  // Roblox's page re-renders parts of the header as its own data arrives and can drop foreign nodes. Instead of a
  // page-wide observer, re-check three times shortly after load (a few querySelector calls each, then stop).
  for (const ms of [2500, 6000, 12000]) setTimeout(paint, ms);
}

// ── Bulk leave (STATE-CHANGING, default off) ──────────────────────────────────
/** DELETE /v1/groups/{id}/users/{me}. Throws ApiError (with retryAfter on 429) so the sequential runner can back off. */
const leaveGroup = (gid: number, uid: number) => rbx<unknown>(`${GROUPS_API}/groups/${gid}/users/${uid}`, { method: "DELETE", expectedViewer: uid, ttl: 0, retry429: false }).then(() => undefined);

function listPage() {
  injectStyle("roxtra-groupextras", CSS);
  const root = h("div", { id: "rx-gx-leave" });
  const open = h("button", { class: "rx-gx-btn", onclick: () => openLeave() }, "Leave communities");
  root.append(open);
  document.body.append(root);

  function openLeave() {
    const body = h("div", { class: "rx-gx-body" });
    let alive = true, busy = false;
    const close = openOverlay("Leave communities", body, () => { alive = false; });
    const msg = h("div", { class: "rx-gx-msg" }, "Loading your communities…");
    body.append(msg);
    void (async () => {
      try {
        const uid = await viewerId();
        if (!uid) throw new ApiError(401, "logged out");
        const rows = await rbx<{ data: RoleRow[] }>(`${GROUPS_API}/users/${uid}/groups/roles?includeLocked=true`, { private: true, ttl: 30_000 });
        if (!alive) return;
        select(uid, leaveCandidates(rows.data ?? []));
      } catch (e) {
        msg.textContent = e instanceof ApiError && (e.status === 401 || e.status === 403) ? "Log in to Roblox to use this." : "Could not load your communities.";
      }
    })();

    function select(uid: number, cands: LeaveCandidate[], chosen = new Set<number>()) {
      let q = "";
      const list = h("div", null);
      const count = h("span", { class: "rx-gx-sub" });
      const go = h("button", { class: "rx-gx-btn rx-danger rx-gx-go", disabled: true, onclick: () => confirm(uid, cands, [...chosen]) }, "Leave selected…");
      const draw = () => {
        const shown = cands.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
        list.replaceChildren(...shown.map((c) => h("label", { class: "rx-gx-row rx-gx-pick", "data-gid": c.id },
          h("input", { type: "checkbox", checked: chosen.has(c.id), onchange: (e: Event) => { (e.target as HTMLInputElement).checked ? chosen.add(c.id) : chosen.delete(c.id); sync(); } }),
          h("div", null, h("b", null, c.name), h("div", { class: "rx-gx-sub" }, c.role)))));
        if (!shown.length) list.append(h("div", { class: "rx-gx-msg" }, cands.length ? "No communities match." : "You are not in any community you can leave."));
      };
      const sync = () => { count.textContent = `${chosen.size} of ${cands.length} selected`; go.toggleAttribute("disabled", chosen.size === 0); };
      const search = h("input", { type: "text", placeholder: "Search your communities", oninput: () => { q = search.value; draw(); } });
      body.replaceChildren(
        h("div", { class: "rx-gx-sub", style: { marginBottom: "8px" } }, "Communities you own are not listed (Roblox does not let you leave those). Nothing happens until you confirm the exact list."),
        h("div", { class: "rx-gx-bar2" }, search, count, go), list);
      draw(); sync();
    }

    function confirm(uid: number, cands: LeaveCandidate[], ids: number[]) {
      const who = resolveLeave(ids, cands);
      if (!who.length) return;
      const yes = h("button", { class: "rx-gx-btn rx-danger rx-gx-yes", onclick: (e: Event) => { if (e.isTrusted && yes.isConnected) void run(uid, who); } }, `Yes, leave ${who.length} communit${who.length === 1 ? "y" : "ies"}`);
      const no = h("button", { class: "rx-gx-btn rx-gx-no", onclick: () => select(uid, cands, new Set(ids)) }, "Cancel");
      body.replaceChildren(h("div", { class: "rx-gx-confirm" },
        h("b", null, `You are about to leave ${who.length} communit${who.length === 1 ? "y" : "ies"}:`),
        h("ul", null, ...who.map((c) => h("li", null, `${c.name} (id ${c.id})`))),
        h("div", { class: "rx-gx-sub" }, "One at a time with a short delay. To rejoin you would have to join each one again."),
        h("div", { class: "rx-gx-bar2", style: { marginTop: "8px" } }, yes, no)));
      no.focus();
    }

    async function run(uid: number, who: LeaveCandidate[]) {
      if (busy) return;
      busy = true;
      const prog = h("div", { class: "rx-gx-msg rx-gx-prog" }, `Leaving 0/${who.length}…`);
      body.replaceChildren(prog);
      const byId = new Map(who.map((c) => [c.id, c.name]));
      const res = await runSequential(who.map((c) => c.id), async (id) => {
        if (await freshViewerId() !== uid || !alive) throw new ApiError(401, "Account or page changed");
        return leaveGroup(id, uid);
      }, {
        delayMs: 1500, maxRetries: 4,
        onProgress: (n, total) => { if (alive) prog.textContent = `Leaving ${n}/${total}…`; },
        stopped: () => !alive,
      });
      busy = false;
      if (!alive) return;
      const name = (id: number) => byId.get(id) ?? String(id);
      body.replaceChildren(
        h("div", { class: "rx-gx-msg rx-gx-result" }, `Left ${res.done.length} of ${who.length}.${res.failed.length ? ` ${res.failed.length} failed.` : ""}${res.skipped.length ? ` ${res.skipped.length} skipped (stopped).` : ""}`),
        h("ul", null, ...res.done.map((id) => h("li", null, `Left: ${name(id)}`))),
        h("ul", null, ...res.failed.map((f) => h("li", null, `Failed (${f.status || "network"}): ${name(f.id)}`))),
        h("div", { class: "rx-gx-bar2" }, h("button", { class: "rx-gx-btn", onclick: () => { close(); location.reload(); } }, "Close and refresh")));
    }
  }
}

// ── Communities list (Roblox's fixed sidebar): local folders + pending join requests ──────────────
// Roblox draws this list itself, so nothing of it is moved, re-parented or re-created: folders and the saved order only set `order`
// (the list becomes a one-column flex box), `display` and data-attributes on Roblox's own rows, and Roxtra's rows are added to the
// same list. The sidebar is `position: fixed`: nothing here puts transform/filter/contain/content-visibility on it or an ancestor.
const ITEM = ".groups-list-item";
const LAST = 100000;   // `order` of the rows that always come last: the "New folder" row, then the pending section

/** The community id of one of Roblox's list rows, from its link. null when the row has no community link. */
function itemId(el: Element): number | null {
  const a = el.matches("a[href]") ? el : el.querySelector("a[href]");
  const href = a?.getAttribute("href");
  if (!href) return null;
  try { return groupIdFromPath(new URL(href, location.origin).pathname); } catch { return null; }
}

async function listExtras(s: Settings) {
  const wantFolders = !!s["groups.folders"], wantPending = !!s["groups.pendingRequests"];
  if (!wantFolders && !wantPending) return;
  const uid = await viewerId();
  if (!uid) return;
  const sidebar = await waitFor<HTMLElement>(".groups-list-sidebar", 15000);
  if (!sidebar || sidebar.dataset.rxList) return;
  sidebar.dataset.rxList = "1";
  injectStyle("roxtra-groupextras", CSS);

  let org = wantFolders ? normalizeOrg(await readMine(K_ORG).catch(() => undefined)) : emptyOrg();
  let pending: Pending[] = [];
  let rows: Row[] = [];
  const folderEls = new Map<string, HTMLElement>();
  const save = () => { void writeMine(K_ORG, org); apply(); };

  // ── pending join requests: one call, drawn only when there is at least one ──
  if (wantPending) {
    void rbx<unknown>("https://groups.roblox.com/v1/user/groups/pending", { ttl: 120_000, private: true }).then(parsePending, () => []).then((p) => { pending = p; apply(); });
  }
  const drawPending = (listEl: HTMLElement) => {
    // Roblox can move the real rows into a nested list after the first draw.
    sidebar.querySelectorAll(".rx-gx-pend").forEach((n) => n.remove());
    if (!pending.length) return;
    let n = LAST + 1;
    const head = h("div", { class: "groups-list-heading rx-gx-pend", "data-rx-row": "1", style: { order: String(n++) } }, "Pending requests");
    listEl.append(head, ...pending.map((p) => h("a", { class: "groups-list-item rx-gx-pend", "data-rx-row": "1", href: `/communities/${p.id}/`, style: { order: String(n++) } },
      h("span", { class: "groups-list-item-thumbnail" }),
      h("div", { class: "group-list-item-info" }, p.name))));
  };

  // ── folders ──
  function folderRow(listEl: HTMLElement, r: Extract<Row, { kind: "folder" }>): HTMLElement {
    let el = folderEls.get(r.folder.id);
    if (!el) {
      el = h("div", { class: "groups-list-item rx-gx-folder", "data-rx-row": "1", "data-rx-folder": r.folder.id, draggable: "true", title: "Click to open or close. Double-click the name to rename." },
        h("span", { class: "rx-gx-chev" }), h("span", { class: "rx-gx-fname" }), h("span", { class: "content-muted text-caption-medium rx-gx-count" }),
        h("button", { type: "button", class: "rx-gx-x2", title: "Delete folder (communities stay in your list)" }, "×"));
      folderEls.set(r.folder.id, el);
    }
    if (el.parentElement !== listEl) listEl.append(el);
    const name = el.querySelector<HTMLElement>(".rx-gx-fname")!;
    if (!name.querySelector("input")) name.textContent = r.folder.name;
    el.querySelector<HTMLElement>(".rx-gx-count")!.textContent = String(r.count);
    el.toggleAttribute("data-open", r.folder.open);
    return el;
  }
  function addRow(listEl: HTMLElement): HTMLElement {
    let el = sidebar!.querySelector<HTMLElement>(".rx-gx-add");
    if (!el) el = h("div", { class: "groups-list-item rx-gx-add content-muted", "data-rx-row": "1", "data-rx-add": "1" }, h("span", { class: "rx-gx-fname" }, "+ New folder"));
    if (el.parentElement !== listEl) listEl.append(el);
    const label = el.querySelector<HTMLElement>(".rx-gx-fname")!;
    if (!label.querySelector("input")) label.textContent = "+ New folder";
    el.style.order = String(LAST - 1);
    return el;
  }
  function drawFolders(listEl: HTMLElement, items: HTMLElement[]) {
    const byId = new Map<number, HTMLElement>();
    for (const el of items) { const id = itemId(el); if (id !== null && !byId.has(id)) byId.set(id, el); }
    listEl.dataset.rxFlex = "1";
    rows = layoutOf(org, [...byId.keys()]);
    const closed = new Set(org.folders.filter((f) => !f.open).map((f) => f.id));
    const live = new Set<string>();
    rows.forEach((r, i) => {
      if (r.kind === "folder") { live.add(r.folder.id); folderRow(listEl, r).style.order = String(i); return; }
      const el = byId.get(r.id)!;
      el.style.order = String(i);
      if (r.folder) el.dataset.rxFold = r.folder; else delete el.dataset.rxFold;
      el.style.display = r.folder && closed.has(r.folder) ? "none" : "";
      el.setAttribute("draggable", "true");
    });
    for (const [id, el] of folderEls) if (!live.has(id)) { el.remove(); folderEls.delete(id); }
    addRow(listEl);
  }

  // one observer on the sidebar only; it is paused while Roxtra edits the list, so it never reacts to its own changes
  let timer = 0;
  const obs = new MutationObserver(() => { clearTimeout(timer); timer = window.setTimeout(apply, 60); });
  function apply() {
    obs.disconnect();
    try {
      const items = [...sidebar!.querySelectorAll<HTMLElement>(ITEM)].filter((el) => !el.dataset.rxRow);
      const listEl = items[0]?.parentElement ?? sidebar!.querySelector<HTMLElement>(".groups-list-items-container");
      if (!listEl) return;
      if (wantFolders) drawFolders(listEl, items);
      if (wantPending) drawPending(listEl);
    } finally { obs.observe(sidebar!, { childList: true, subtree: true }); }
  }

  if (wantFolders) wireFolders();
  apply();

  function editName(host: HTMLElement, initial: string, done: (name: string | null) => void) {
    const box = host.querySelector<HTMLElement>(".rx-gx-fname")!;
    const input = h("input", { type: "text", class: "rx-gx-edit", maxlength: String(MAX_NAME), value: initial, placeholder: "Folder name" });
    let over = false;
    const end = (ok: boolean) => { if (over) return; over = true; const v = input.value; box.textContent = ""; done(ok ? v : null); };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); });
    input.addEventListener("blur", () => end(true));
    input.addEventListener("click", (e) => e.stopPropagation());
    box.textContent = "";
    box.append(input);
    input.focus(); input.select();
  }

  function wireFolders() {
    let drag: { kind: "item"; id: number } | { kind: "folder"; id: string } | null = null;
    let marked: HTMLElement | null = null;
    const mark = (el: HTMLElement | null, mode = "") => { if (marked && marked !== el) delete marked.dataset.rxDrop; marked = el; if (el) { if (mode) el.dataset.rxDrop = mode; else delete el.dataset.rxDrop; } };
    const rowOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>(`${ITEM}`) : null);
    type Info = { k: "folder"; folder: string } | { k: "add" } | { k: "item"; id: number | null };
    const info = (el: HTMLElement): Info => el.dataset.rxFolder ? { k: "folder", folder: el.dataset.rxFolder } : el.dataset.rxAdd ? { k: "add" } : { k: "item", id: itemId(el) };

    /** What dropping on `el` (at pointer height `y`) would do: the new Org and how to mark the row. null = not a drop target. */
    function planDrop(el: HTMLElement, y: number): { next: Org; mode: string } | null {
      if (!drag || !sidebar!.contains(el)) return null;
      const cur = rows.flatMap((x) => (x.kind === "item" ? [x.id] : []));   // what is drawn now, so unplaced rows are in the order
      const r = el.getBoundingClientRect();
      const upper = y < r.top + r.height / 2;
      const i = info(el);
      if (i.k === "add") return drag.kind === "item" ? { next: placeItem(org, drag.id, { folder: null }, cur), mode: "into" } : { next: placeFolder(org, drag.id, null, cur), mode: "into" };
      if (i.k === "folder") {
        if (drag.kind === "item") return { next: placeItem(org, drag.id, { folder: i.folder }, cur), mode: "into" };
        return { next: placeFolder(org, drag.id, i.folder, cur), mode: "before" };
      }
      const at = rows.findIndex((x) => x.kind === "item" && x.id === i.id);
      if (at < 0 || i.id === null) return null;
      const me = rows[at] as Extract<Row, { kind: "item" }>;
      if (drag.kind === "folder") return { next: placeFolder(org, drag.id, me.folder ?? me.id, cur), mode: "before" };
      if (upper) return { next: placeItem(org, drag.id, { folder: me.folder, before: me.id }, cur), mode: "before" };
      const nx = rows[at + 1];
      const before = !nx ? null : nx.kind === "folder" ? (me.folder ? null : nx.folder.id) : nx.folder === me.folder ? nx.id : null;
      return { next: placeItem(org, drag.id, { folder: me.folder, before }, cur), mode: "after" };
    }

    sidebar!.addEventListener("dragstart", (e) => {
      const el = rowOf(e.target);
      if (!el || el.dataset.rxAdd || !el.hasAttribute("draggable")) return;
      const i = info(el);
      drag = i.k === "folder" ? { kind: "folder", id: i.folder } : i.k === "item" && i.id !== null ? { kind: "item", id: i.id } : null;
      if (!drag) return;
      e.dataTransfer?.setData("text/plain", "roxtra-community-list");
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
    });
    sidebar!.addEventListener("dragover", (e) => {
      const el = rowOf(e.target);
      const p = el ? planDrop(el, e.clientY) : null;
      if (!p) { mark(null); return; }
      e.preventDefault();
      mark(el, p.mode);
    });
    sidebar!.addEventListener("dragleave", (e) => { if (!sidebar!.contains(e.relatedTarget as Node | null)) mark(null); });
    sidebar!.addEventListener("dragend", () => { drag = null; mark(null); });
    sidebar!.addEventListener("drop", (e) => {
      const el = rowOf(e.target);
      const p = el ? planDrop(el, e.clientY) : null;
      mark(null);
      if (!p) { drag = null; return; }
      e.preventDefault();
      drag = null;
      org = p.next;
      save();
    });

    sidebar!.addEventListener("click", (e) => {
      const t = e.target as Element;
      const el = rowOf(t);
      if (!el) return;
      if (el.dataset.rxAdd) {
        if (el.querySelector("input")) return;
        editName(el, "", (name) => { if (name) { org = addFolder(org, name, newFolderId(org)); save(); } else { el.querySelector<HTMLElement>(".rx-gx-fname")!.textContent = "+ New folder"; } });
        return;
      }
      const fid = el.dataset.rxFolder;
      if (!fid) return;
      if (t.closest(".rx-gx-x2")) { org = removeFolder(org, fid); save(); return; }
      if (t.closest("input")) return;
      org = toggleFolder(org, fid); save();
    });
    sidebar!.addEventListener("dblclick", (e) => {
      const t = e.target as Element;
      const el = rowOf(t);
      const fid = el?.dataset.rxFolder;
      if (!el || !fid || !t.closest(".rx-gx-fname") || t.closest("input")) return;
      const cur = org.folders.find((f) => f.id === fid)?.name ?? "";
      editName(el, cur, (name) => { if (name) org = renameFolder(org, fid, name); save(); });
    });
  }
}

async function main() {
  const s = await loadSettings();
  let gid: number | undefined;
  const route = () => {
    const next = groupIdFromPath(location.pathname) || 0;
    if (next === gid) return;
    gid = next;
    document.querySelectorAll(".rx-gx-created,.rx-gx-funds,.rx-gx-visits,.rx-gx-hidden,.rx-gx-check,#rx-gx-leave").forEach(el => el.remove());
    if (gid) groupPage(gid, s);
    else if (isGroupListPath(location.pathname) && s["groups.bulkLeave"]) listPage();
    if (gid || isGroupListPath(location.pathname)) void listExtras(s);
  };
  route();
  if (window.navigation) {
    window.navigation.addEventListener("currententrychange", route);
  } else {
    // pushState skips popstate. Check the path when Roblox redraws the community.
    window.addEventListener("popstate", route);
    let path = location.pathname;
    new MutationObserver(() => {
      if (location.pathname === path) return;
      path = location.pathname;
      route();
    }).observe(document.getElementById("content") ?? document.body, { childList: true, subtree: true, characterData: true });
  }
}
void main();
