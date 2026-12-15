// "Roxtra details" card on /users/<id>/profile: friends-since + mutual friends, private notes, social links,
// creator stats (playing now across their experiences), joined date / age band / most-played-together game.
// Own card mounted under Roblox's profile header (it does not touch the Avatar Inspector, friends or banned scripts).
// Efficiency: no page-wide observers, one IntersectionObserver on our own card, nothing fetched before it is visible,
// a handful of cached GETs/POSTs through shared/api.ts. Notes never leave chrome.storage.local.
// Adapted from RoValra (GPL-3.0) content/features/profile/friends/friendsSince.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/friends/mutualFriends.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/profileNotes.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/socialLinks.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/creatorStats.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/lastplayed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getUser, rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { readMine, writeMine } from "../shared/userData";
import {
  STRATEGY, aggregateGames, compact, insightsBody, normalizeNote, normalizeNotes, ownedCommunities, parseInsights,
  parseSocialLinks, spanLabel, withNote, MAX_NOTE, EMPTY_INSIGHTS,
  type Insights, type Membership, type NotesMap, type SocialLink,
} from "../shared/profileextras";

const CSS = `
#rx-pd{margin:12px 0;padding:10px 14px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font:13px/1.4 var(--rx-font)}
#rx-pd.rx-float{position:fixed;left:16px;bottom:64px;z-index:9998;width:min(340px,calc(100vw - 32px));box-shadow:var(--rx-shadow-2);margin:0}
#rx-pd *{box-sizing:border-box}
#rx-pd [hidden]{display:none!important}
#rx-pd .rx-hd{display:flex;align-items:center;gap:8px}
#rx-pd h3{margin:0;font-size:14px;font-weight:700;color:var(--rx-text-strong)}
#rx-pd .rx-tg{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:16px;line-height:1;opacity:.7;padding:0 4px}
#rx-pd .rx-bd{margin-top:8px;display:flex;flex-direction:column;gap:8px;}
#rx-pd .rx-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#rx-pd .rx-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:99px;background:var(--rx-surface-0);border:1px solid var(--rx-line);font-size:12px;font-weight:600;color:inherit;font-family:inherit;white-space:nowrap}
#rx-pd button.rx-chip{cursor:pointer}
#rx-pd button.rx-chip:hover{border-color:var(--rx-emph)}
#rx-pd .rx-lbl{font-size:11px;text-transform:uppercase;letter-spacing:.04em;opacity:.65;margin-right:2px}
#rx-pd a{color:var(--rx-link);text-decoration:none;font-weight:600}
#rx-pd a:hover{text-decoration:underline}
#rx-pd .rx-list{display:flex;flex-wrap:wrap;gap:4px 10px;max-height:110px;overflow:auto;font-size:12px;width:100%}
#rx-pd .rx-note{width:100%;text-align:left;cursor:text;border:1px dashed var(--rx-line);background:transparent;color:inherit;border-radius:var(--rx-r2);padding:6px 8px;font:inherit;white-space:pre-wrap;word-break:break-word}
#rx-pd .rx-note.rx-empty{opacity:.6}
#rx-pd textarea{width:100%;resize:vertical;min-height:44px;font:inherit;padding:6px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-emph);background:var(--rx-surface-0);color:inherit}
#rx-pd .rx-hint{font-size:11px;opacity:.6}
`;

const KEY_NOTES = "roxtra.profile.notes";
const KEY_MIN = "roxtra.profile.cardMin";
const store = chrome.storage.local;
const MAX_GAME_PAGES = 4;   // 4 x 50 = at most 200 experiences are summed; shown as "200+" when capped
const BATCH = 50;

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

// ── data ────────────────────────────────────────────────────────────────────────────────────────
const insights = (strategy: string) =>
  rbx<unknown>("https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", {
    method: "POST", body: insightsBody([uid], strategy), ttl: 300_000, retry429: false,
  }).then((r) => parseInsights(r, uid)).catch(() => EMPTY_INSIGHTS);

const profileAbout = () =>
  rbx<unknown>("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
    method: "POST", ttl: 300_000, retry429: false,
    body: { profileId: String(uid), profileType: "User", components: [{ component: "About" }], includeComponentOrdering: false },
  }).then(parseSocialLinks).catch((): SocialLink[] => []);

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
const chip = (label: string, ...kids: (Node | string)[]) =>
  h("span", { class: "rx-chip" }, ...(label ? [h("span", { class: "rx-lbl" }, label)] : []), ...kids);

function noteRow(initial: string): HTMLElement {
  let current = initial;
  const host = h("div", { class: "rx-note-host" });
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
  return h("div", { class: "rx-row", "data-rx": "note" }, host);
}

async function fill(body: HTMLElement, s: Settings, authed: number | null) {
  const own = authed === uid;
  const row = (key: string) => { const r = h("div", { class: "rx-row", "data-rx": key }); r.hidden = true; body.append(r); return r; };
  const show = (r: HTMLElement, ...kids: (Node | string)[]) => { r.replaceChildren(...kids); r.hidden = false; };
  const jobs: Promise<unknown>[] = [];

  const facts = row("facts"), together = row("together"), creator = row("creator"), social = row("social");

  if (s["profileExtras.notes"] && !own && authed != null) body.append(noteRow((await readNotes())[String(uid)] ?? ""));

  const wantInsights = authed != null && !own && (s["profileExtras.friends"] || s["profileExtras.extras"]);
  if (wantInsights) jobs.push((async () => {
    const ins: Insights = await insights(STRATEGY.TC);
    const kids: Node[] = [];
    if (s["profileExtras.friends"]) {
      if (ins.friendsSince) kids.push(chip("Friends", `${spanLabel(ins.friendsSince, Date.now()) || "today"} (since ${fmtDate(ins.friendsSince)})`));
      if (ins.mutual.length) {
        const list = h("div", { class: "rx-list" }, ins.mutual.slice(0, 40).map((m) => h("a", { href: `/users/${m.id}/profile` }, m.name || `#${m.id}`)));
        const co = h("div", { class: "rx-co rx-shut" }, h("div", { class: "rx-co-in" }, list)); // collapsed by default, animates open
        const btn = h("button", { type: "button", class: "rx-chip", "aria-expanded": "false",
          onclick: () => { const shut = co.classList.toggle("rx-shut"); btn.setAttribute("aria-expanded", String(!shut)); } },
        `${ins.mutual.length} mutual friend${ins.mutual.length === 1 ? "" : "s"} ▾`);
        kids.push(btn);
        facts.after(co);
      }
    }
    if (s["profileExtras.extras"] && ins.ageBand) kids.push(chip("Age", `${ins.ageBand} verified`));
    if (kids.length) { facts.append(...kids); facts.hidden = false; }
    if (s["profileExtras.extras"] && ins.friendsSince) {
      const pt = (await insights(STRATEGY.PROFILE)).playedTogether;
      if (pt?.have && pt.universeId) {
        const g = await rbx<{ data: { id: number; name: string; rootPlaceId: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${pt.universeId}`, { ttl: 300_000 }).catch(() => null);
        const game = g?.data?.find((x) => x.id === pt.universeId && x.rootPlaceId > 0);
        if (game) show(together, h("span", { class: "rx-lbl" }, "You play together most"), h("a", { href: `/games/${game.rootPlaceId}/-` }, game.name));
      }
    }
  })().catch(() => {}));

  if (s["profileExtras.extras"]) jobs.push(getUser(uid).then((u) => {
    const ms = Date.parse(u.created);
    if (Number.isFinite(ms)) { facts.prepend(chip("Joined", `${fmtDate(ms)} (${spanLabel(ms, Date.now()) || "today"})`)); facts.hidden = false; }
  }).catch(() => {}));

  if (s["profileExtras.social"]) jobs.push(profileAbout().then((links) => {
    if (!links.length) return;
    show(social, h("span", { class: "rx-lbl" }, "Links"), ...links.map((l) =>
      h("a", { class: "rx-chip", href: l.url, target: "_blank", rel: "noopener noreferrer nofollow", title: l.url }, `${l.label}: ${l.text === l.label ? "open" : l.text}`)));
  }).catch(() => {}));

  // creator stats fan out over several pages of games: start them when the browser is idle, after the page's own work
  if (s["profileExtras.creator"]) jobs.push(idle().then(creatorStats).then(({ games, comm }) => {
    const kids: Node[] = [];
    if (games.count > 0) {
      kids.push(chip("", `${compact(games.playing)} playing now`),
        chip("", `${compact(games.visits)} visits`),
        chip("", `${games.count}${games.capped ? "+" : ""} experience${games.count === 1 ? "" : "s"}`));
    }
    if (comm.count > 0) kids.push(chip("", `Owns ${comm.count} communit${comm.count === 1 ? "y" : "ies"} (${compact(comm.members)} members)`));
    if (kids.length) show(creator, h("span", { class: "rx-lbl" }, "Creator"), ...kids);
  }).catch(() => {}));

  await Promise.allSettled(jobs);
}

const idle = () => new Promise<void>((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => r(), { timeout: 2000 }) : setTimeout(r, 200)));

function whenVisible(el: Element, cb: () => void) {
  if (typeof IntersectionObserver !== "function") { cb(); return; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); cb(); } });
  io.observe(el);
}

async function main() {
  if (!uid) return;
  const s = await loadSettings();
  if (!s["profileExtras.enabled"]) return;
  injectStyle("roxtra-profileextras", CSS);

  const min = !!(await store.get(KEY_MIN))[KEY_MIN];
  const body = h("div", { class: "rx-bd" });
  const tg = h("button", { type: "button", class: "rx-tg", "aria-label": "Collapse or expand", title: "Collapse or expand" }, min ? "▸" : "▾");
  const card = h("section", { id: "rx-pd", class: min ? "rx-min" : "" }, h("div", { class: "rx-hd" }, h("h3", null, "Roxtra details"), tg), h("div", { class: "rx-co" }, h("div", { class: "rx-co-in" }, body)));
  tg.addEventListener("click", () => {
    const now = card.classList.toggle("rx-min");
    tg.textContent = now ? "▸" : "▾";
    void store.set({ [KEY_MIN]: now });
  });

  // Mount under Roblox's profile header; the header sits in React's tree, so re-attach if a re-render drops us (scoped, 15 s max).
  const overlay = await waitFor<HTMLElement>(".profile-header-overlay", 10_000);
  if (overlay?.parentElement) {
    overlay.insertAdjacentElement("afterend", card);
    const host = overlay.parentElement;
    const obs = new MutationObserver(() => { if (!card.isConnected && overlay.isConnected) overlay.insertAdjacentElement("afterend", card); });
    obs.observe(host, { childList: true });
    setTimeout(() => obs.disconnect(), 15_000);
  } else {
    card.classList.add("rx-float");          // layout not found (Roblox changed it): safe floating fallback
    document.body.append(card);
  }

  whenVisible(card, async () => {
    const authed = await viewerId(); // shared/session.ts: meta tag first, else one call per page for every bundle
    await fill(body, s, authed);
    if (!body.childElementCount || [...body.children].every((c) => (c as HTMLElement).hidden)) card.remove(); // nothing to show
  });
}

void main();
