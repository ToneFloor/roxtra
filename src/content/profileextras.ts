// Extras on /users/<id>/profile, placed inside Roblox's own UI instead of a card of ours:
// Friendship duration sits in the stats row, with the Rolimon's graph link below.
// Other details load when "more" opens Roblox's About dialog.
// Notes never leave chrome.storage.local.
// Adapted from RoValra (GPL-3.0) content/features/profile/friends/friendsSince.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/friends/mutualFriends.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/profileNotes.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/creatorStats.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/lastplayed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getUser, rbx, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { rolimonsPlayerLink } from "../shared/rolimons";
import { getRolimonsPlayer } from "../shared/rolimonsClient";
import { readMine, writeMine } from "../shared/userData";
import { formatLastOnline, presenceMap, statusLine } from "../shared/home";
import {
  STRATEGY, aggregateGames, compact, insightsBody, normalizeNote, normalizeNotes, ownedCommunities, parseInsights,
  spanLabel, withNote, MAX_NOTE, EMPTY_INSIGHTS, type Membership, type NotesMap,
} from "../shared/profileextras";

// Roblox's own utility classes, read from the live profile (2026-12-15): the stats pills and the About dialog's sections.
const PILL = "relative flex justify-center items-center radius-circle stroke-none padding-left-medium padding-right-medium height-800 text-label-medium bg-shift-300 content-action-utility";
const DIALOG_HEAD = ".foundation-web-dialog-content .group-description-dialog-body-header";

const CSS = `
.flex-nowrap:has(> .rx-stat){flex-wrap:wrap}
.user-profile-header .rx-stat[data-rx=friends]{color:var(--rx-text-strong);opacity:1}
.user-profile-header a.rx-stat{display:block;align-self:flex-start;width:fit-content;max-width:100%;color:#145bcd;font-size:16px;font-weight:600;line-height:24px;text-decoration:none}
body.dark-theme .user-profile-header a.rx-stat{color:#78b5ff}
@media(prefers-color-scheme:dark){body:not(.light-theme) .user-profile-header a.rx-stat{color:#78b5ff}}
.user-profile-header a.rx-stat:hover{text-decoration:underline;text-underline-offset:3px}
.user-profile-header a.rx-stat:focus-visible{outline:2px solid currentColor;outline-offset:3px}
#rx-about [hidden],#rx-about:not(:has(> :not([hidden]))){display:none!important}
#rx-about h3{margin:0}
#rx-about a{color:inherit;text-decoration:underline}
#rx-about .rx-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:12px 8px}
#rx-about .rx-list a{min-width:0;text-align:center;text-decoration:none;font:inherit;font-size:14px;font-weight:500;line-height:20px;border-radius:var(--rx-r2)}
#rx-about .rx-list a:focus-visible{outline:2px solid currentColor;outline-offset:2px}
#rx-about .rx-list span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-about .rx-list a:hover span{text-decoration:underline;text-underline-offset:2px}
#rx-about .rx-face{width:60px;height:60px;margin:0 auto 4px;border-radius:50%;overflow:hidden;background:var(--rx-surface-3);font-size:22px;line-height:60px}
#rx-about .rx-face:empty::before{content:attr(data-initial)}
#rx-about .rx-face img{display:block;width:100%;height:100%}
#rx-about .rx-note{width:100%;text-align:left;cursor:text;border:1px solid var(--rx-line);background:transparent;color:inherit;border-radius:var(--rx-r2);padding:8px 12px;font:inherit;white-space:pre-wrap;word-break:break-word}
#rx-about .rx-note:hover{border-color:var(--rx-line-strong)}
#rx-about .rx-note.rx-empty{color:var(--rx-text-muted)}
#rx-about textarea{display:block;width:100%;box-sizing:border-box;resize:vertical;min-height:60px;font:inherit;padding:8px 12px;border-radius:var(--rx-r2);border:1px solid var(--rx-emph);background:transparent;color:inherit}
#rx-about .rx-hint{margin-top:4px;font-size:12px;color:var(--rx-text-muted)}
`;

const KEY_NOTES = "roxtra.profile.notes";
const MAX_GAME_PAGES = 4;   // 4 x 50 = at most 200 experiences are summed; shown as "200+" when capped
const BATCH = 50;

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

// ── data ────────────────────────────────────────────────────────────────────────────────────────
const insights = (strategy: string) =>
  rbx<unknown>("https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", {
    method: "POST", body: insightsBody([uid], strategy), ttl: 300_000, retry429: false,
  }).then((r) => parseInsights(r, uid)).catch(() => EMPTY_INSIGHTS);

type GameRow = { id: number; playing?: number; visits?: number };
async function creatorStats(): Promise<{ games: ReturnType<typeof aggregateGames> & { capped: boolean }; comm: ReturnType<typeof ownedCommunities> }> {
  const ids: number[] = [];
  let cursor = "", capped = false;
  for (let page = 0; page < MAX_GAME_PAGES; page++) {
    const r = await rbx<{ data: { id: number }[]; nextPageCursor: string | null }>(
      `https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=50&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      { ttl: 120_000 });
    for (const g of r.data ?? []) if (Number.isSafeInteger(g?.id)) ids.push(g.id);
    cursor = r.nextPageCursor ?? "";
    if (!cursor) break;
    if (page === MAX_GAME_PAGES - 1) capped = true;
  }
  const rows: GameRow[] = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    const r = await rbx<{ data: GameRow[] }>(`https://games.roblox.com/v1/games?universeIds=${ids.slice(i, i + BATCH).join(",")}`, { ttl: 60_000 });
    rows.push(...(r.data ?? []));
  }
  const memberships = await rbx<{ data: Membership[] }>(`https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, { ttl: 300_000 })
    .then((r) => r.data ?? []).catch((): Membership[] => []);
  return { games: { ...aggregateGames(rows), capped }, comm: ownedCommunities(memberships, uid) };
}

// ── notes storage ───────────────────────────────────────────────────────────────────────────────
// Notes are per Roblox account (roxtra.profile.notes@<your user id>, see userData.ts): your notes are never shown to another
// account on this browser. Logged out: no note box, nothing read, nothing saved.
const readNotes = async (): Promise<NotesMap> => normalizeNotes(await readMine(KEY_NOTES));
const writeNote = async (note: string): Promise<string> => {
  const next = withNote(await readNotes(), uid, note);   // re-read right before writing so other tabs' notes survive
  if (!(await writeMine(KEY_NOTES, next))) throw new Error("not signed in");
  return next[String(uid)] ?? "";
};

// ── UI ──────────────────────────────────────────────────────────────────────────────────────────
function noteRow(initial: string): HTMLElement {
  let current = initial;
  const host = h("div");
  const show = () => {
    host.replaceChildren(h("button", {
      type: "button", class: current ? "rx-note" : "rx-note rx-empty", title: "Private note, only stored in this browser. Click to edit.",
      onclick: edit,
    }, current || "Add a private note (only you can see it)"));
  };
  function edit() {
    const ta = h("textarea", { maxlength: MAX_NOTE, rows: 2, "aria-label": "Private note about this user" });
    ta.value = current;
    let save = true, done = false;
    const finish = async () => {
      if (done) return; done = true;
      const next = normalizeNote(ta.value);
      if (!save || next === current) { show(); return; }
      const prev = current;
      current = next; show();
      try { current = await writeNote(next); } catch { current = prev; }
      show();
    };
    ta.addEventListener("blur", finish);
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); save = false; ta.blur(); }
      else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ta.blur(); }
    });
    host.replaceChildren(ta, h("div", { class: "rx-hint" }, "Ctrl+Enter or click away to save, Esc to cancel. Private: stays in this browser."));
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  show();
  return host;
}

/** Runs cb once, when el is first on screen (a hidden or display:none element never is: no request). Without IntersectionObserver: shortly after. */
function whenVisible(el: Element, cb: () => void) {
  if (typeof IntersectionObserver !== "function") { setTimeout(cb, 200); return; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); cb(); } });
  io.observe(el);
}

const once = <T>(f: () => Promise<T>) => { let p: Promise<T> | undefined; return () => (p ??= f()); };
const friendInfo = once(() => insights(STRATEGY.TC));

/** React can replace the header while either request is in flight. */
async function profileHeader(s: Settings, other: boolean) {
  const showDuration = s["profileExtras.friends"] && other;
  if (!showDuration && !s["profile.rolimons"]) return;
  const ROW_LINK = ".user-profile-header a.radius-circle";
  const anchor = await waitFor(ROW_LINK);
  const header = anchor?.closest(".profile-header-overlay") ?? anchor?.closest(".user-profile-header");
  if (!header) return;
  let duration: HTMLSpanElement | undefined, graph: HTMLAnchorElement | undefined;
  const place = () => {
    const row = header.querySelector(ROW_LINK)?.parentElement;
    if (!row) return;
    if (duration && !row.querySelector(".rx-stat")) row.append(duration);
    if (graph && !row.nextElementSibling?.matches("a.rx-stat")) row.after(graph);
  };
  const obs = new MutationObserver(place);
  obs.observe(header, { childList: true, subtree: true });
  setTimeout(() => obs.disconnect(), 15_000);

  if (s["profile.rolimons"]) void getRolimonsPlayer(uid).then((p) => {
    if (!p) return;
    const figures = [];
    if (p.value) figures.push(`value ${p.value.toLocaleString()}`);
    if (p.rap) figures.push(`RAP ${p.rap.toLocaleString()}`);
    graph = h("a", { class: "rx-stat", "data-rx": "rolimons", href: rolimonsPlayerLink(uid),
      title: "View graph on Rolimon's", target: "_blank", rel: "noopener noreferrer" }, `Rolimon's ${figures.join(" · ")}`);
    place();
  });
  if (showDuration) void friendInfo().then(({ friendsSince: ms }) => {
    if (!ms) return;
    const span = spanLabel(ms, Date.now());
    duration = h("span", { class: `${PILL} rx-stat`, "data-rx": "friends", title: `Friends since ${fmtDate(ms)}` },
      h("span", { class: "padding-y-xsmall text-no-wrap text-truncate-end" }, span && span !== "today" ? `Friends for ${span}` : "Friends since today"));
    place();
  });
}

/** Our sections for the About dialog. All slots exist from the start (hidden), so the order never depends on which answer comes first. */
function aboutSections(s: Settings, authed: number | null, host: Element): HTMLElement {
  const other = authed != null && authed !== uid;
  const root = h("div", { id: "rx-about", class: "gap-xxlarge flex flex-col" });
  const slot = (key: string, title: string) => {
    const body = h("div", { class: "text-body-medium" });
    const sec = h("div", { class: "gap-small flex flex-col", "data-rx": key }, h("h3", { class: "group-description-dialog-body-header text-heading-small block" }, title), body);
    sec.hidden = true;
    root.append(sec);
    return (...kids: (Node | string)[]) => { body.replaceChildren(...kids); sec.hidden = false; };
  };
  const joined = slot("joined", "Joined"), online = slot("online", "Last online"), mutual = slot("mutual", "Mutual friends"), age = slot("age", "Verified age"),
    together = slot("together", "You play together most"), creator = slot("creator", "Creator"), note = slot("note", "Private note");

  if (s["profileExtras.extras"]) whenVisible(host, () => {
    const dialog = host.closest(".foundation-web-dialog-content") ?? host;
    const hasJoined = () => dialog.querySelector("[data-testid*=join-date i],.profile-join-date") ||
      [...dialog.querySelectorAll("span,dt,h3")].some((el) => !root.contains(el) &&
        /^(?:join(?:ed)? date|date joined|joined)\b/i.test(el.textContent?.trim() ?? ""));
    if (!host.isConnected || hasJoined()) return;
    void getUser(uid).then((u) => {
      const ms = Date.parse(u.created);
      if (Number.isFinite(ms) && host.isConnected && !hasJoined()) joined(`${fmtDate(ms)} (${spanLabel(ms, Date.now()) || "today"})`);
    }).catch(() => {});
  });

  if (s["profileExtras.extras"] && other) void rbx<unknown>("https://presence.roblox.com/v1/presence/users", { method: "POST", body: { userIds: [uid] }, ttl: 20_000, retry429: false }).then((r) => {
    const p = presenceMap([r]).get(uid);
    if (!p) return;
    const text = p.kind === "offline" ? formatLastOnline(p.lastOnline, Date.now()) : p.kind === "online" ? "Online now" : `Online now · ${statusLine(p, Date.now()).text}`;
    if (text) online(text); // Roblox leaves the time out for some players: no section then
  }).catch(() => {});

  if (other && (s["profileExtras.friends"] || s["profileExtras.extras"])) void friendInfo().then(async (ins) => {
    if (s["profileExtras.friends"] && ins.mutual.length) {
      const list = h("div", { class: "rx-list" });
      const friends = ins.mutual.slice(0, 40).map(({ id, name }) => {
        const label = name || `#${id}`;
        const face = h("div", { class: "rx-face", "aria-hidden": "true", "data-initial": [...label][0].toUpperCase() });
        list.append(h("a", { href: `/users/${id}/profile`, title: label, "aria-description": `#${id}` }, face, h("span", null, label)));
        return { id, face };
      });
      mutual(list, ins.mutual.length > 40 ? `and ${ins.mutual.length - 40} more` : "");
      whenVisible(list, () => {
        if (!list.getClientRects().length) return;
        friends.forEach(({ id, face }) => void thumb("users/avatar-headshot", id).then((url) => {
          if (!url || !list.isConnected) return;
          const img = h("img", { alt: "" });
          img.onload = () => face.append(img);
          img.src = url;
        }));
      });
    }
    if (!s["profileExtras.extras"]) return;
    if (ins.ageBand) age(ins.ageBand);
    if (!ins.friendsSince) return;
    const pt = (await insights(STRATEGY.PROFILE)).playedTogether;
    if (!pt?.have || !pt.universeId) return;
    const g = await rbx<{ data: { id: number; name: string; rootPlaceId: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${pt.universeId}`, { ttl: 300_000 });
    const game = g.data?.find((x) => x.id === pt.universeId && x.rootPlaceId > 0);
    if (game) together(h("a", { href: `/games/${game.rootPlaceId}/-` }, game.name));
  }).catch(() => {});

  // Up to 4 pages of games + 4 batches of details + 1 group call: only once the dialog is on screen. (Not `root`: it is display:none until a section has text, so it never intersects.)
  if (s["profileExtras.creator"]) whenVisible(host, () => void creatorStats().then(({ games, comm }) => {
    const parts: string[] = [];
    if (games.count > 0) parts.push(`${compact(games.playing)} playing now`, `${compact(games.visits)} visits`, `${games.count}${games.capped ? "+" : ""} experience${games.count === 1 ? "" : "s"}`);
    if (comm.count > 0) parts.push(`owns ${comm.count} communit${comm.count === 1 ? "y" : "ies"} (${compact(comm.members)} members)`);
    if (parts.length) creator(parts.join(" · "));
  }).catch(() => {}));

  if (s["profileExtras.notes"] && other) void readNotes().then((n) => note(noteRow(n[String(uid)] ?? "")));
  return root;
}

async function main() {
  if (!uid) return;
  const s = await loadSettings();
  if (!s["profileExtras.enabled"]) return;
  injectStyle("roxtra-profileextras", CSS);

  // Roblox builds the dialog anew on every click. Our node goes last in it, and React drops it together with the dialog.
  document.addEventListener("click", async (e) => {
    if (!(e.target as Element | null)?.closest?.(".profile-platform-container .more-btn")) return;
    const [head, authed] = await Promise.all([waitFor(DIALOG_HEAD, 5000), viewerId()]);
    if (head?.isConnected && !document.getElementById("rx-about")) { const host = head.parentElement?.parentElement; if (host) host.append(aboutSections(s, authed, host)); }
  }, true);

  const authed = await viewerId(); // shared/session.ts: meta tag first, else one call per page for every bundle
  await profileHeader(s, authed != null && authed !== uid);
}

void main();
