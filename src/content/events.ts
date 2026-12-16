// Adapted from RoValra (GPL-3.0) content/features/games/about/events.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Events and "add to playlist" on game pages (/games/*). A small bundle with its own section, separate from gameextras/servers.
// Lazy: nothing is requested until you click Events. Then one request lists the experience's current and upcoming events
// (apis.roblox.com/virtual-events/v1/universes/{id}/virtual-events?fromUtc=...) and one small request per event gets its "going"
// count (.../virtual-events/{id}/rsvps/counters). Both work logged out (checked live 2026-12-15).
// Add to calendar = a generated .ics download (UTC times). Reminders are saved per account (key D.REMINDERS_KEY); the
// background worker (background/notify.ts) keeps one alarm per reminder and shows the notification.
// Not changed: Roblox's own Events section and its Notify Me / Join buttons (those change your account; this panel never does).
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, closeAnimated } from "../shared/dom";
import { icon } from "../shared/icons";
import { rbx } from "../shared/api";
import * as D from "../shared/discover";
import { writeMine } from "../shared/userData";
import { downloadText, ensureStyle, loadPlaylists, openAddToPlaylist, openPlaylists, readKey, toast, type GameRef } from "../shared/discoverUi";

const CSS = `
#rx-ev-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px}
#rx-ev-bar:empty{display:none}
#rx-ev{margin:0 0 12px;padding:12px;border-radius:var(--rx-r3);background:var(--rx-surface-1);border:1px solid var(--rx-line-strong);font:13px var(--rx-font);color:var(--rx-text)}
#rx-ev .hd{display:flex;align-items:center;gap:8px;margin-bottom:6px}#rx-ev .hd h3{flex:1;margin:0;font-size:16px;color:var(--rx-text-strong)}
.rx-ev-row{display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--rx-line)}
.rx-ev-row img,.rx-ev-row .ph{width:128px;height:72px;border-radius:var(--rx-r2);object-fit:cover;background:var(--rx-surface-3);flex:none}
.rx-ev-row .tx{flex:1;min-width:0}
.rx-ev-row h4{margin:0 0 2px;font-size:16px;overflow-wrap:anywhere}.rx-ev-row h4 a{color:var(--rx-text-strong)}
.rx-ev-row .sub{opacity:.8;overflow-wrap:anywhere}
.rx-ev-row .when{margin:4px 0;font-variant-numeric:tabular-nums}
.rx-ev-row .acts{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px}
.rx-ev-chip{display:inline-block;font-weight:700;font-size:12px;padding:1px 8px;border-radius:99px;color:#fff;margin-right:6px;vertical-align:middle}
.rx-ev-chip.live{background:var(--rx-pos)}.rx-ev-chip.upcoming{background:var(--rx-text-muted)}
.rx-ev-going{font-weight:700}
#rx-ev .foot{margin-top:8px;color:var(--rx-text-muted);font-size:12px}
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

async function renderPanel(panel: HTMLElement, ctx: Ctx) {
  const body = h("div", null, h("div", { class: "rx-dc-msg" }, "Loading events..."));
  panel.replaceChildren(
    h("div", { class: "hd" }, h("h3", null, "Events"), h("button", { class: "rx-dc-x", type: "button", "aria-label": "Close", onclick: () => closeAnimated(panel, { remove: true }) }, icon("close", 16))), body);
  let events: D.GameEvent[];
  try { events = await fetchEvents(ctx.universeId); }
  catch { body.replaceChildren(h("div", { class: "rx-dc-msg" }, "Could not load events right now. Try again in a minute.")); return; }
  if (!events.length) { body.replaceChildren(h("div", { class: "rx-dc-msg" }, "No current or upcoming events for this experience.")); return; }

  const now = Date.now();
  let rem = S["events.reminders"] ? await reminderOp({ type: "prune" }).catch(() => D.normalizeReminders()) : D.normalizeReminders();
  const rows: HTMLElement[] = [];
  const going = new Map<string, HTMLElement>();
  const thumbs = new Map<number, HTMLImageElement>();
  for (const e of events) {
    const phase = D.eventPhase(e, now);
    const when = phase === "live"
      ? `Started ${D.formatEventTime(e.startMs)}${e.endMs ? `, ends ${D.formatEventTime(e.endMs, { zone: true })}` : ""}`
      : `${D.formatEventTime(e.startMs, { zone: !e.endMs })}${e.endMs ? ` to ${D.formatEventTime(e.endMs, { zone: true })}` : ""}  (${D.untilText(e.startMs, now)})`;
    const goingEl = h("span", { class: "rx-ev-going", "data-going": e.id }, "");
    going.set(e.id, goingEl);
    const acts = h("div", { class: "acts" },
      h("button", { class: "rx-dc-btn", type: "button", "data-ics": e.id, onclick: () => { downloadText(`roxtra-${fileName(e.title)}.ics`, D.buildIcs([toIcs(e, ctx)], { alarmMin: leadMin() }), "text/calendar"); toast("Calendar file downloaded"); } }, "Add to calendar"));
    if (S["events.reminders"] && phase === "upcoming") {
      const btn = h("button", { class: "rx-dc-btn", type: "button", "data-remind": e.id }, "");
      const label = () => {
        const on = !!rem.items[e.id];
        btn.textContent = on ? `Reminder saved (${rem.items[e.id].leadMin} min before)` : "Remind me";
        btn.classList.toggle("on", on);
        btn.title = on ? "Click to remove. Saved on this device only." : `Save a reminder ${leadMin()} minutes before the start. Saved on this device only.`;
      };
      label();
      btn.addEventListener("click", async () => {
        try { rem = await reminderOp(rem.items[e.id] ? { type: "remove", id: e.id } : { type: "add", event: e, leadMin: leadMin() }); label(); }
        catch (err) { toast((err as Error).message || "Could not save the reminder"); }
      });
      acts.append(btn);
    }
    rows.push(h("div", { class: "rx-ev-row", "data-event": e.id },
      (() => { if (!e.thumbnailId) return h("div", { class: "ph" }); const im = h("img", { alt: "", loading: "lazy", width: 128, height: 72 }); thumbs.set(e.thumbnailId, im); return im; })(),
      h("div", { class: "tx" },
        h("h4", null, h("span", { class: `rx-ev-chip ${phase}` }, phase === "live" ? "Live now" : "Upcoming"), h("a", { href: D.eventUrl(e.id) }, e.title)),
        e.subtitle ? h("div", { class: "sub" }, e.subtitle) : null,
        h("div", { class: "when" }, when),
        h("div", null, goingEl),
        acts)));
  }
  const foot: Node[] = [];
  if (events.length > 1) foot.push(h("button", { class: "rx-dc-btn", id: "rx-ev-all", type: "button", onclick: () => { downloadText(`roxtra-${fileName(ctx.name || "events")}-events.ics`, D.buildIcs(events.map((e) => toIcs(e, ctx)), { alarmMin: leadMin() }), "text/calendar"); toast("Calendar file downloaded"); } }, "Add all to calendar"));
  foot.push(h("div", { class: "foot" }, `Times are in your time zone (${Intl.DateTimeFormat().resolvedOptions().timeZone}). Going counts are Roblox's public numbers.`));
  body.replaceChildren(...rows, h("div", { class: "rx-dc-row", style: { flexWrap: "wrap", alignItems: "center" } }, ...foot));
  // event pictures: one batched lookup of the media ids (Roblox serves them through the assets thumbnail API)
  if (thumbs.size) void rbx<{ data?: { targetId: number; state: string; imageUrl: string | null }[] }>(`https://thumbnails.roblox.com/v1/assets?assetIds=${[...thumbs.keys()].join(",")}&size=384x216&format=Webp&returnPolicy=PlaceHolder`, { ttl: 600_000 })
    .then((r) => { for (const d of r.data ?? []) if (d.state === "Completed" && d.imageUrl) thumbs.get(d.targetId)?.setAttribute("src", d.imageUrl); }).catch(() => {});
  // going counts: one small request per event (cached), filled in as they arrive
  await Promise.all(events.slice(0, 12).map(async (e) => {
    const n = await fetchGoing(e.id);
    const el = going.get(e.id);
    if (el && n != null) el.textContent = `${n.toLocaleString()} going`;
  }));
}

async function boot() {
  S = await loadSettings();
  const wantEvents = S["events.panel"] === true, wantPl = S["discover.playlists"] === true;
  if (!wantEvents && !wantPl) return;
  const meta = await waitFor("#game-detail-meta-data", 20000);
  if (!meta) return;
  const ctx = readCtx();
  if (!ctx) return;
  const tabs = await waitFor<HTMLElement>("#horizontal-tabs", 20000);
  const host = tabs?.closest<HTMLElement>(".rbx-tabs-horizontal") ?? tabs?.parentElement;
  if (!host) return;
  ensureStyle();
  injectStyle("rx-ev-style", CSS);
  const bar = h("div", { id: "rx-ev-bar" });
  host.before(bar);
  if (wantEvents) {
    const btn = h("button", { class: "rx-dc-btn", id: "rx-ev-btn", type: "button", title: "Current and upcoming events for this experience" }, "Events");
    btn.addEventListener("click", () => {
      const open = document.getElementById("rx-ev");
      if (open) { closeAnimated(open, { remove: true }); btn.classList.remove("on"); return; }
      const panel = h("div", { id: "rx-ev", role: "region", "aria-label": "Events" });
      bar.after(panel);
      btn.classList.add("on");
      void renderPanel(panel, ctx);
    });
    bar.append(btn);
  }
  if (wantPl) {
    const add = h("button", { class: "rx-dc-btn", id: "rx-pl-add", type: "button", title: "Put this experience in one of your local playlists" }, "Add to playlist");
    const refresh = (s?: D.PlaylistState) => {
      const n = D.playlistsWith(s ?? cur, ctx.universeId).length;
      add.textContent = n ? `In ${n} playlist${n === 1 ? "" : "s"}` : "Add to playlist";
      add.classList.toggle("on", n > 0);
    };
    let cur = await loadPlaylists();
    refresh();
    add.addEventListener("click", () => void openAddToPlaylist(add, ctx, (s) => { cur = s; refresh(s); }));
    bar.append(add, h("button", { class: "rx-dc-btn", id: "rx-pl-open", type: "button", onclick: () => void openPlaylists() }, "Playlists"));
  }
}
void boot();
