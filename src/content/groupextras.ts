// Adapted from RoValra (GPL-3.0) features/groups/{createDate,placevisits,groupFundsPill,hiddenGroupGames,Antibots,bulkLeave}.js and features/profile/grouprole.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Group tools on /communities/<id> and /groups/<id> pages (created date, place visits, funds pill, your role, hidden games,
// member check) and on the communities list (bulk leave). Everything is lazy: the pills do a handful of cached requests,
// the overlays fetch only after a click. Bulk leave is the only state-changing call: default OFF, exact-list confirm, one
// request at a time with a delay and 429 backoff.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { deferToRoGold } from "../shared/coexist";
import { ApiError, getAuthedUserId, rbx } from "../shared/api";
import { runBulkUnfriend as runSequential } from "../shared/friends";
import {
  baseRoleIds, canSeeFunds, dHash, fmtDate, groupIdFromPath, hiddenOnly, isGroupListPath, leaveCandidates, likeRatio,
  resolveLeave, scoreMembers, similarClusters, sortGames, totalVisits, viewerRole,
  type FlaggedMember, type GameSort, type GameStats, type GroupGame, type GroupMember, type LeaveCandidate, type Membership, type RoleRow,
} from "../shared/groupextras";

const CSS = `
.rx-gx-pill{display:inline-flex;align-items:center;gap:4px;border-radius:99px;padding:2px 10px;font-size:12px;font-weight:600;background:var(--color-surface-300,#e3e5e8);color:var(--color-content-default,#333);text-decoration:none}
a.rx-gx-pill:hover{filter:brightness(.95)}
.rx-gx-created{font-size:12px;margin-top:2px;color:var(--color-content-default,#333);opacity:.85}
.rx-gx-bar{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.rx-gx-btn{cursor:pointer;border:1px solid var(--color-common-divider,rgba(128,128,128,.45));background:var(--color-surface-200,transparent);color:var(--color-content-default,inherit);border-radius:8px;padding:6px 12px;font:600 13px system-ui,sans-serif}
.rx-gx-btn:hover{background:var(--color-surface-300,rgba(128,128,128,.2))}
.rx-gx-btn.rx-danger{background:#d6453d;border-color:transparent;color:#fff}
.rx-gx-btn[disabled]{opacity:.45;cursor:default}
.rx-gx-back{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font:13px system-ui,sans-serif}
.rx-gx-modal{width:min(900px,calc(100vw - 24px));max-height:88vh;display:flex;flex-direction:column;border-radius:var(--rx-radius,12px);background:var(--color-surface-100,#f5f5f7);color:var(--color-content-default,#333);box-shadow:0 12px 40px rgba(0,0,0,.45)}
.rx-gx-modal *{box-sizing:border-box}
.rx-gx-head{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--color-common-divider,rgba(128,128,128,.3))}
.rx-gx-head h3{margin:0;font-size:17px;color:var(--color-content-emphasis,inherit)}
.rx-gx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:22px;line-height:1}
.rx-gx-body{padding:12px 16px;overflow:auto}
.rx-gx-bar2{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
.rx-gx-modal select,.rx-gx-modal input[type=text]{font:inherit;padding:4px 8px;border-radius:8px;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));background:var(--color-surface-0,#fff);color:inherit}
.rx-gx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.rx-gx-card{display:block;border-radius:10px;overflow:hidden;background:var(--color-surface-200,#fff);text-decoration:none;color:inherit;border:1px solid var(--color-common-divider,rgba(128,128,128,.25))}
.rx-gx-card img{width:100%;aspect-ratio:1;object-fit:cover;background:var(--color-surface-300,#ddd);display:block}
.rx-gx-card div{padding:6px 8px}
.rx-gx-card b{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-gx-sub{font-size:12px;opacity:.75}
.rx-gx-row{display:flex;align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.25))}
.rx-gx-row img{width:44px;height:44px;border-radius:50%;background:var(--color-surface-300,#ddd);flex:none}
.rx-gx-row a{color:var(--color-content-link,inherit);font-weight:700;text-decoration:none}
.rx-gx-score{margin-left:auto;border-radius:99px;padding:2px 10px;font-weight:700;color:#fff;white-space:nowrap}
.rx-gx-msg{padding:10px 0;opacity:.85}
.rx-gx-confirm{border:2px solid #d6453d;border-radius:8px;padding:10px;margin:8px 0}
.rx-gx-confirm ul{margin:6px 0;padding-left:18px;max-height:34vh;overflow:auto}
#rx-gx-leave{position:fixed;right:16px;bottom:16px;z-index:9999}
#rx-gx-leave .rx-gx-btn{border-radius:99px;padding:9px 16px;background:var(--color-selection-start,#335fff);border-color:transparent;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.25)}
`;

const GROUPS_API = "https://groups.roblox.com/v1";
const GAMES_API = "https://games.roblox.com";
const THUMBS = "https://thumbnails.roblox.com/v1";
const PILL = "flex items-center bg-surface-300 radius-circle text-caption-medium padding-x-medium padding-y-xsmall rx-gx-pill";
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
  rbx<Membership>(`${GROUPS_API}/groups/${gid}/membership`, { ttl: 120_000 }).catch((e) => {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null; // logged out / not allowed
    throw e;
  });

// ── Pills on the group header ─────────────────────────────────────────────────
function pill(text: string, title?: string, href?: string, cls = ""): HTMLElement {
  return h(href ? "a" : "span", { class: `${PILL} ${cls}`.trim(), title, href }, text);
}

async function addCreated(gid: number) {
  const owner = await waitFor<HTMLElement>(".profile-header-details-owner-name");
  if (!owner || groupIdFromPath(location.pathname) !== gid || document.querySelector(".rx-gx-created")) return;
  const date = fmtDate(await getCreated(gid).catch(() => undefined));
  if (!date || document.querySelector(".rx-gx-created")) return;
  owner.insertAdjacentElement("afterend", h("div", { class: "rx-gx-created text-caption-medium" }, `Created ${date}`));
}

const insightsBox = () => document.querySelector<HTMLElement>(".profile-insights-container") ?? waitFor<HTMLElement>(".profile-insights-container", 5000);

async function addVisits(gid: number) {
  if (document.querySelector(".rx-gx-visits")) return;
  try {
    const { games, capped } = await getAllGames(gid, 2, 10);
    const box = await insightsBox();
    if (!box || document.querySelector(".rx-gx-visits") || groupIdFromPath(location.pathname) !== gid) return;
    const v = totalVisits(games);
    const p = pill(`${v.toLocaleString("en-US")}${capped ? "+" : ""} Place Visits`,
      "Total visits across the public games of this community" + (capped ? " (first 500 games)" : ""), undefined, "rx-gx-visits");
    box.insertBefore(p, box.children[1] ?? null);
  } catch { /* rate limited or blocked: no pill */ }
}

async function addRoleAndFunds(gid: number, wantRole: boolean, wantFunds: boolean) {
  const m = await getMembership(gid).catch(() => null);
  if (!m || groupIdFromPath(location.pathname) !== gid) return;
  const role = wantRole ? viewerRole(m) : null;
  let box = await insightsBox();   // Roblox re-renders this row once membership loads, so look it up again instead of keeping the old element
  if (!box) return;
  if (role && !document.querySelector(".rx-gx-role")) box.append(pill(`Your role: ${role.name}`, `Rank ${role.rank}`, undefined, "rx-gx-role"));
  if (!wantFunds || !canSeeFunds(m) || document.querySelector(".rx-gx-funds")) return;
  const [cur, vis] = await Promise.all([
    rbx<{ robux?: number }>(`https://economy.roblox.com/v1/groups/${gid}/currency`, { ttl: 60_000 }).catch(() => null),
    rbx<{ areGroupFundsVisible?: boolean }>(`${GROUPS_API}/groups/${gid}/settings`, { ttl: 120_000 }).catch(() => null),
  ]);
  box = await insightsBox();
  if (!cur || !Number.isFinite(cur.robux) || !box || document.querySelector(".rx-gx-funds")) return;
  const isPublic = typeof vis?.areGroupFundsVisible === "boolean" ? vis.areGroupFundsVisible : null;
  const tip = isPublic === true ? "Community funds (visible to all members)" : isPublic === false ? "Community funds (hidden from regular members, you can see them through your role)" : "Community funds (you can see them through your role)";
  box.append(pill(`R$ ${cur.robux!.toLocaleString("en-US")}${isPublic === false ? " (private)" : ""}`, tip, `/communities/configure?id=${gid}#!/revenue/summary`, "rx-gx-funds"));
}

// ── Overlay shell ───────────────────────────────────────────────────────────
function openOverlay(title: string, body: HTMLElement, onClose?: () => void): () => void {
  const back = h("div", { class: "rx-gx-back" });
  const close = () => { document.removeEventListener("keydown", onKey); back.remove(); onClose?.(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  back.addEventListener("mousedown", (e) => { if (e.target === back) close(); });
  back.append(h("div", { class: "rx-gx-modal", role: "dialog", "aria-label": title },
    h("div", { class: "rx-gx-head" }, h("h3", null, title), h("button", { class: "rx-gx-x", title: "Close", onclick: close }, "×")),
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
/** 9x8 greyscale grid of a headshot, or null if the image cannot be read (CORS or load error). */
function headshotGray(url: string): Promise<number[] | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 9; c.height = 8;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 9, 8);
        const d = ctx.getImageData(0, 0, 9, 8).data, g: number[] = [];
        for (let i = 0; i < d.length; i += 4) g.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        resolve(g);
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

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
  const color = m.score >= 85 ? "#e34040" : m.score >= 60 ? "#f58d42" : "#c99a00";
  const why = [m.nameCount > 1 ? `display name used by ${m.nameCount} members` : "", m.avatarGroup > 1 ? `avatar near-identical to ${m.avatarGroup - 1} other${m.avatarGroup > 2 ? "s" : ""}` : ""].filter(Boolean).join("; ");
  return h("div", { class: "rx-gx-row", "data-uid": m.user.userId },
    h("img", { src: img, alt: "" }),
    h("div", null, h("a", { href: `/users/${m.user.userId}/profile`, target: "_blank", rel: "noopener" }, m.user.displayName), h("div", { class: "rx-gx-sub" }, `@${m.user.username} · ${why}`)),
    h("span", { class: "rx-gx-score", style: { background: color }, title: "Suspicion score, 0-100" }, `Score ${m.score}`));
}

// ── Group page entry ────────────────────────────────────────────────────────────
function groupPage(gid: number, s: Settings, rogold: boolean) {
  injectStyle("roxtra-groupextras", CSS);
  const wantVisits = !!s["groups.placeVisits"] && !rogold, wantRole = !!s["groups.viewerRole"], wantFunds = !!s["groups.fundsPill"] && !rogold;
  const wantHidden = !!s["groups.hiddenGames"], wantCheck = !!s["groups.memberCheck"];

  async function ensureBar() {
    const header = await waitFor<HTMLElement>(".group-profile-header");
    if (!header || header.querySelector(".rx-gx-bar")) return;
    const bar = h("div", { class: "rx-gx-bar" });
    if (wantHidden) bar.append(h("button", { class: "rx-gx-btn rx-gx-hidden", onclick: () => openHiddenGames(gid) }, "Hidden games"));
    if (wantCheck) bar.append(h("button", { class: "rx-gx-btn rx-gx-check", onclick: () => openMemberCheck(gid) }, "Check members"));
    const desc = header.querySelector(".description-container");
    if (desc) desc.after(bar); else header.append(bar);
  }
  // Every step is idempotent (checks for its own element, data comes from the request cache).
  const paint = () => {
    if (groupIdFromPath(location.pathname) !== gid) return;
    if (s["groups.createdDate"] && !rogold) void addCreated(gid);
    if (wantVisits) void addVisits(gid);
    if (wantRole || wantFunds) void addRoleAndFunds(gid, wantRole, wantFunds);
    if (wantHidden || wantCheck) void ensureBar();
  };
  paint();
  // Roblox's page re-renders parts of the header as its own data arrives and can drop foreign nodes. Instead of a
  // page-wide observer, re-check three times shortly after load (a few querySelector calls each, then stop).
  for (const ms of [2500, 6000, 12000]) setTimeout(paint, ms);
}

// ── Bulk leave (STATE-CHANGING, default off) ──────────────────────────────────
let csrf = "";
/** DELETE /v1/groups/{id}/users/{me}. Throws ApiError (with retryAfter on 429) so the sequential runner can back off. */
async function leaveGroup(gid: number, uid: number): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${GROUPS_API}/groups/${gid}/users/${uid}`, { method: "DELETE", credentials: "include", headers: csrf ? { "x-csrf-token": csrf } : {} });
    if (res.status === 403 && res.headers.get("x-csrf-token")) { csrf = res.headers.get("x-csrf-token")!; continue; }
    if (res.ok) return;
    const ra = Number(res.headers.get("retry-after"));
    throw new ApiError(res.status, `leave ${gid}: ${res.status}`, ra > 0 ? ra : 0);
  }
  throw new ApiError(403, `leave ${gid}: csrf`);
}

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
        const uid = await getAuthedUserId();
        const rows = await rbx<{ data: RoleRow[] }>(`${GROUPS_API}/users/${uid}/groups/roles?includeLocked=true`, { ttl: 30_000 });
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
      const yes = h("button", { class: "rx-gx-btn rx-danger rx-gx-yes", onclick: () => void run(uid, who) }, `Yes, leave ${who.length} communit${who.length === 1 ? "y" : "ies"}`);
      const no = h("button", { class: "rx-gx-btn rx-gx-no", onclick: () => select(uid, cands, new Set(ids)) }, "Cancel");
      body.replaceChildren(h("div", { class: "rx-gx-confirm" },
        h("b", null, `You are about to leave ${who.length} communit${who.length === 1 ? "y" : "ies"}:`),
        h("ul", null, ...who.map((c) => h("li", null, `${c.name} (id ${c.id})`))),
        h("div", { class: "rx-gx-sub" }, "One at a time with a short delay. To rejoin you would have to join each one again."),
        h("div", { class: "rx-gx-bar2", style: { marginTop: "8px" } }, yes, no)));
    }

    async function run(uid: number, who: LeaveCandidate[]) {
      if (busy) return;
      busy = true;
      const prog = h("div", { class: "rx-gx-msg rx-gx-prog" }, `Leaving 0/${who.length}…`);
      body.replaceChildren(prog);
      const byId = new Map(who.map((c) => [c.id, c.name]));
      const res = await runSequential(who.map((c) => c.id), (id) => leaveGroup(id, uid), {
        delayMs: 1500, maxRetries: 4,
        onProgress: (n, total) => { if (alive) prog.textContent = `Leaving ${n}/${total}…`; },
      });
      busy = false;
      if (!alive) return;
      const name = (id: number) => byId.get(id) ?? String(id);
      body.replaceChildren(
        h("div", { class: "rx-gx-msg rx-gx-result" }, `Left ${res.done.length} of ${who.length}.${res.failed.length ? ` ${res.failed.length} failed.` : ""}${res.skipped.length ? ` ${res.skipped.length} skipped (logged out).` : ""}`),
        h("ul", null, ...res.done.map((id) => h("li", null, `Left: ${name(id)}`))),
        h("ul", null, ...res.failed.map((f) => h("li", null, `Failed (${f.status || "network"}): ${name(f.id)}`))),
        h("div", { class: "rx-gx-bar2" }, h("button", { class: "rx-gx-btn", onclick: () => { close(); location.reload(); } }, "Close and refresh")));
    }
  }
}

async function main() {
  const s = await loadSettings();
  const gid = groupIdFromPath(location.pathname);
  if (gid) {
    // RoGold shows the created date, place visits and funds too; step aside on those three only.
    groupPage(gid, s, await deferToRoGold(s));
  } else if (isGroupListPath(location.pathname) && s["groups.bulkLeave"]) {
    listPage();
  }
}
void main();
