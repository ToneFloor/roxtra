// Adapted from RoValra (GPL-3.0) content/features/games/about/events.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Event reminders on game pages (/games/*): a plain section in the About tab, under Description. Roblox already shows the event cards
// (picture, Join, Notify Me) at the top of About, so this only adds what they lack: going counts, calendar files and local reminders (off by default).
// Nothing is requested until Description scrolls near the screen, and nothing is shown when there are no events or the lookup fails.
// One request lists the current and upcoming events (apis.roblox.com/virtual-events/v1/universes/{id}/virtual-events?fromUtc=...) and
// one small request per event gets its "going" count (.../virtual-events/{id}/rsvps/counters). Both work logged out (checked live 2026-12-15).
// Add to calendar = a generated .ics download (UTC times). Reminders are saved per account (key D.REMINDERS_KEY); the
// background worker (background/notify.ts) keeps one alarm per reminder and shows the notification.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import * as D from "../shared/discover";
import { writeMine } from "../shared/userData";
import { downloadText, ensureStyle, readKey, toast, type GameRef } from "../shared/discoverUi";

const CSS = `
#rx-ev{margin:0 0 24px}
#rx-ev .container-header{display:flex;align-items:center;justify-content:space-between;gap:12px}#rx-ev .container-header::before,#rx-ev .container-header::after{display:none}
.rx-ev-row{display:flex;gap:16px;align-items:center;padding:12px 0;border-top:1px solid var(--rx-line)}
.rx-ev-row .tx{flex:1;min-width:0}
.rx-ev-row a{font-size:16px;font-weight:500;color:var(--rx-text-strong);overflow-wrap:anywhere}
.rx-ev-row .when{margin-top:2px;font-size:14px;color:var(--rx-text-muted);font-variant-numeric:tabular-nums}
.rx-ev-acts{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;flex:none}
@media (max-width:767px){.rx-ev-row{flex-direction:column;align-items:flex-start;gap:8px}.rx-ev-acts{justify-content:flex-start}}
`;

type Ctx = GameRef;
const MIN = 60_000;
let S: Settings = {};

function readCtx(): Ctx | null {
  const m = document.getElementById("game-detail-meta-data");
  const universeId = D.positiveId(m?.dataset.universeId), rootPlaceId = D.positiveId(m?.dataset.rootPlaceId) ?? D.positiveId(m?.dataset.placeId);
  return universeId && rootPlaceId ? { universeId, rootPlaceId, name: m?.dataset.placeName ?? "" } : null;
}

async function fetchEvents(universeId: number): Promise<D.GameEvent[]> {
  const from = new Date(Math.floor(Date.now() / MIN) * MIN).toISOString();
  const all: D.GameEvent[] = [];
  let cursor = "";
  for (let i = 0; i < 3; i++) {
    const r = await rbx<{ data?: unknown[]; nextPageCursor?: string }>(
      `https://apis.roblox.com/virtual-events/v1/universes/${universeId}/virtual-events?fromUtc=${encodeURIComponent(from)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      { ttl: 120_000, retry429: false });
    all.push(...D.normalizeEvents(r));
    cursor = r.nextPageCursor ?? "";
    if (!cursor) break;
  }
  return D.sortEvents(all, Date.now());
}
const fetchGoing = (id: string) =>
  rbx<unknown>(`https://apis.roblox.com/virtual-events/v1/virtual-events/${id}/rsvps/counters`, { ttl: 120_000, retry429: false }).then(D.goingCount).catch(() => null);

const leadMin = () => Number(S["events.reminderLead"]) || 15;
const toIcs = (e: D.GameEvent, ctx: Ctx): D.IcsEvent => ({ id: e.id, title: e.title, subtitle: e.subtitle, description: e.description, startMs: e.startMs, endMs: e.endMs, url: D.eventUrl(e.id), location: ctx.name ? `${ctx.name} on Roblox` : "Roblox" });
const fileName = (s: string) => (s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "event");

async function reminderState() { return D.normalizeReminders(await readKey(D.REMINDERS_KEY)); }
async function reminderOp(op: D.ReminderOp) {
  const next = D.applyReminderOp(await readKey(D.REMINDERS_KEY), op); // per account (key@<user id>); logged out: nothing saved
  if (!(await writeMine(D.REMINDERS_KEY, next))) throw new Error("not signed in");
  return next;
}

async function renderSection(after: HTMLElement, ctx: Ctx) {
  const events = await fetchEvents(ctx.universeId).catch(() => []);
  if (!events.length) return;
  const now = Date.now();
  let rem = S["events.reminders"] ? await reminderOp({ type: "prune" }).catch(() => D.normalizeReminders()) : D.normalizeReminders();
  const calendar = (list: D.GameEvent[], name: string) => { downloadText(`roxtra-${fileName(name)}.ics`, D.buildIcs(list.map((e) => toIcs(e, ctx)), { alarmMin: leadMin() }), "text/calendar"); toast("Calendar file downloaded"); };
  const going = new Map<string, HTMLElement>();
  const rows = events.map((e) => {
    const live = D.eventPhase(e, now) === "live";
    const when = live
      ? `Live now${e.endMs ? `, ends ${D.formatEventTime(e.endMs, { zone: true })}` : ""}`
      : `${D.formatEventTime(e.startMs, { zone: true })} (${D.untilText(e.startMs, now)})`;
    const goingEl = h("span", { class: "rx-ev-going" });
    going.set(e.id, goingEl);
    const acts = h("div", { class: "rx-ev-acts" });
    if (S["events.reminders"] && !live) {
      const btn = h("button", { class: "btn-control-xs", type: "button", "data-remind": e.id });
      const label = () => {
        const on = !!rem.items[e.id];
        btn.textContent = on ? "Reminder on" : "Remind me";
        btn.setAttribute("aria-pressed", String(on));
        btn.title = on ? `${rem.items[e.id].leadMin} minutes before the start. Click to remove.` : `Get a browser notification ${leadMin()} minutes before the start`;
      };
      label();
      btn.addEventListener("click", async () => {
        try { rem = await reminderOp(rem.items[e.id] ? { type: "remove", id: e.id } : { type: "add", event: e, leadMin: leadMin() }); label(); }
        catch (err) { toast((err as Error).message || "Could not save the reminder"); }
      });
      acts.append(btn);
    }
    acts.append(h("button", { class: "btn-control-xs", type: "button", "data-ics": e.id, onclick: () => calendar([e], e.title) }, "Add to calendar"));
    return h("div", { class: "rx-ev-row", "data-event": e.id },
      h("div", { class: "tx" }, h("a", { href: D.eventUrl(e.id) }, e.title), h("div", { class: "when" }, when, goingEl)), acts);
  });
  document.getElementById("rx-ev")?.remove();
  after.after(h("section", { id: "rx-ev", "aria-labelledby": "rx-ev-h" },
    h("div", { class: "container-header" }, h("h2", { id: "rx-ev-h" }, "Event reminders"),
      events.length > 1 ? h("button", { class: "btn-control-xs", id: "rx-ev-all", type: "button", onclick: () => calendar(events, `${ctx.name || "game"}-events`) }, "Add all to calendar") : null),
    ...rows));
  // going counts: one small request per event (cached), filled in as they arrive
  await Promise.all(events.slice(0, 12).map(async (e) => {
    const n = await fetchGoing(e.id);
    if (n != null) going.get(e.id)!.textContent = ` · ${n.toLocaleString()} going`;
  }));
}

async function boot() {
  S = await loadSettings();
  if (!S["events.panel"]) return;
  const meta = await waitFor("#game-detail-meta-data", 20000);
  if (!meta) return;
  const ctx = readCtx();
  if (!ctx) return;
  const desc = await waitFor<HTMLElement>(".game-description-container", 20000);
  if (!desc) return;
  ensureStyle();
  injectStyle("rx-ev-style", CSS);
  const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); void renderSection(desc, ctx); } }, { rootMargin: "200px" });
  io.observe(desc);
}
void boot();
