// Experience events (lazy module content/gameevents-ui.js, imported by pages/game.ts while games.events is on): upcoming AND past events with
// how many are going. games.eventsTab: its own "Events" tab (nothing is requested until it is opened); off: a section at the bottom of About,
// loaded when scrolled to. Roblox's own events block on About is left alone. games.eventNotify (default OFF, confirm first) adds Notify me.
// Adapted from RoValra (GPL-3.0) src/content/features/games/about/events.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { joinGame, showLaunch } from "../shared/launch";
import { viewerId } from "../shared/session";
import { formatDate } from "../shared/dateFormat";
import { isOngoing, parseEvents, parseGoing, splitEvents, type GameEvent } from "../shared/rovalraGames";
import { gameContext, gameTab, type GameContext } from "./gameTab";

const CSS = `
.rx-ev h2{margin:0 0 10px;font:700 20px/1.2 var(--rx-font);color:var(--rx-text-strong)}
.rx-ev-bar{display:flex;gap:6px;margin:0 0 10px}
.rx-ev button{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 12px;cursor:pointer}
.rx-ev button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary);border-color:var(--rx-brand)}
.rx-ev button:disabled{opacity:.5;cursor:default}
.rx-ev-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.rx-ev-card{display:flex;flex-direction:column;overflow:hidden;border-radius:var(--rx-r3);background:var(--rx-surface-1);min-width:0}
.rx-ev-pic{display:block;aspect-ratio:16/9;background:var(--rx-surface-3)}.rx-ev-pic img{width:100%;height:100%;object-fit:cover;display:block}
.rx-ev-body{display:flex;flex-direction:column;gap:4px;padding:10px;min-width:0;flex:1}
.rx-ev-body a{color:var(--rx-text-strong);font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-ev-meta{font-size:12px;color:var(--rx-text-muted)}
.rx-ev-text{font-size:13px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.rx-ev-acts{display:flex;gap:6px;margin-top:auto;padding-top:6px}
.rx-ev-msg{color:var(--rx-text-muted);font-size:13px;padding:8px 0}
.rx-ev-more{margin-top:10px}
#rx-events-about{margin:24px 0 8px}
`;
const API = "https://apis.roblox.com/virtual-events";
const PAGE = 9;

function card(e: GameEvent, past: boolean, ctx: GameContext, notify: boolean, now: number): HTMLElement {
  const live = !past && isOngoing(e, now);
  const url = `https://www.roblox.com/events/${e.id}`;
  const pic = h("a", { class: "rx-ev-pic", href: url, tabindex: "-1", "aria-hidden": "true" });
  const going = h("span", { class: "rx-ev-going" });
  const at = past ? e.end : e.start;
  const meta = [live ? "Happening now" : at != null ? formatDate(new Date(at).toISOString(), "absolute") : "", e.category].filter(Boolean).join(" · ");
  const acts = h("div", { class: "rx-ev-acts" });
  let n: number | null = null, on = e.going;
  const paintGoing = () => { going.textContent = n == null ? "" : ` · ${n.toLocaleString()} ${past ? "went" : "going"}`; };
  if (live) acts.append(h("button", { type: "button", "data-rx": "ev-join", onclick: (ev: Event) => {
    if (!ev.isTrusted) return;
    const placeId = e.placeId || ctx.rootPlaceId;
    void joinGame({ kind: "public", placeId });
    showLaunch({ kind: "auto", title: ctx.name });
  } }, "Join"));
  else if (!past && notify) {
    const b = h("button", { type: "button", "data-rx": "ev-notify" }, on ? "Stop notifying" : "Notify me");
    b.addEventListener("click", async (ev) => {
      if (!ev.isTrusted) return;
      const want = !on;
      if (!(await confirmDialog({ title: want ? "Notify you about this event?" : "Stop notifications for this event?",
        body: `${e.title}. ${want ? "Roblox marks you as going and notifies you when it starts." : "Roblox removes you from the people going."}`, confirm: want ? "Notify me" : "Stop" }))) return;
      b.disabled = true;
      try {
        await rbx(`${API}/v1/virtual-events/${e.id}/rsvps`, { method: "POST", body: { rsvpStatus: want ? "going" : "notGoing" }, ttl: 0 });
        on = want; b.textContent = on ? "Stop notifying" : "Notify me";
        if (n != null) { n = Math.max(0, n + (on ? 1 : -1)); paintGoing(); }
      } catch { b.textContent = "Roblox refused. Try again"; }
      finally { b.disabled = false; }
    });
    acts.append(b);
  }
  const el = h("article", { class: "rx-ev-card", "data-id": e.id }, pic,
    h("div", { class: "rx-ev-body" }, h("a", { href: url, title: e.title }, e.title), h("div", { class: "rx-ev-meta" }, meta, going),
      e.text ? h("div", { class: "rx-ev-text" }, e.text) : null, acts));
  if (e.mediaId) void rbx<{ data?: { imageUrl?: string | null }[] }>(`https://thumbnails.roblox.com/v1/assets?assetIds=${e.mediaId}&size=768x432&format=Webp`, { ttl: 600_000, retry429: false })
    .then((r) => { const src = r.data?.[0]?.imageUrl; if (src) pic.append(h("img", { src, alt: "", loading: "lazy" })); }).catch(() => {});
  void rbx<unknown>(`${API}/v1/virtual-events/${e.id}/rsvps/counters`, { ttl: 120_000, retry429: false }).then((r) => { n = parseGoing(r); paintGoing(); }).catch(() => {});
  return el;
}

async function fill(root: HTMLElement, ctx: GameContext, notify: boolean) {
  const msg = h("div", { class: "rx-ev-msg", role: "status" }, "Loading events…");
  root.replaceChildren(h("h2", null, "Events"), msg);
  const now = Date.now(), iso = encodeURIComponent(new Date(now).toISOString());
  let failed = 0;
  const get = (url: string) => rbx<unknown>(url, { ttl: 120_000, retry429: false }).then(parseEvents).catch(() => { failed++; return []; });
  const [a, p] = await Promise.all([
    get(`${API}/v1/universes/${ctx.universeId}/virtual-events?fromUtc=${iso}`),
    get(`${API}/v2/universes/${ctx.universeId}/experience-events?endsBefore=${iso}&visibility=public&limit=40`),
  ]);
  if (failed === 2) { msg.textContent = "Couldn't load events. Reload to try again."; return; }
  const all = splitEvents(a, p, now);
  if (!all.upcoming.length && !all.past.length) { msg.textContent = "This experience has no events."; return; }
  const grid = h("div", { class: "rx-ev-grid" });
  const more = h("button", { type: "button", class: "rx-ev-more" }, "Show more");
  let past = false, shown = 0;
  const list = () => (past ? all.past : all.upcoming);
  const page = () => {
    const next = list().slice(shown, shown + PAGE);
    grid.append(...next.map((e) => card(e, past, ctx, notify, now)));
    shown += next.length;
    more.hidden = shown >= list().length;
    msg.textContent = list().length ? "" : past ? "No past events." : "No upcoming events.";
  };
  const tabs = ([["Upcoming", false], ["Past", true]] as const).map(([label, v]) =>
    h("button", { type: "button", "data-rx": v ? "ev-past" : "ev-up", "aria-pressed": "false", onclick: () => show(v) }, label));
  const show = (v: boolean) => {
    past = v; shown = 0; grid.replaceChildren();
    tabs.forEach((t, i) => t.setAttribute("aria-pressed", String((i === 1) === v)));
    page();
  };
  more.addEventListener("click", page);
  root.replaceChildren(h("h2", null, "Events"), h("div", { class: "rx-ev-bar" }, ...tabs), msg, grid, more);
  show(!all.upcoming.length);
}

async function main() {
  const s = await loadSettings();
  if (!s["games.events"]) return;
  const ctx = await gameContext();
  if (!ctx) return;
  injectStyle("roxtra-events", CSS);
  const notify = !!s["games.eventNotify"] && (await viewerId()) != null;
  let done = false;
  const load = (root: HTMLElement) => { if (!done) { done = true; void fill(root, ctx, notify); } };
  if (s["games.eventsTab"]) {
    await gameTab("rx-events", "Events", "#!/events", async (pane) => { pane.classList.add("rx-ev"); load(pane); });
    return;
  }
  const about = await waitFor<HTMLElement>("#about", 20000);
  if (!about || document.getElementById("rx-events-about")) return;
  const box = h("section", { id: "rx-events-about", class: "rx-ev" }, h("h2", null, "Events"));
  about.append(box);
  const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); load(box); } }, { rootMargin: "200px" });
  io.observe(box);
}
void main();
