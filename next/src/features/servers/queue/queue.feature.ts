// "Queue to join" on a friend's profile: waits for a free seat on the server they are in, then opens Roblox once. Off by default.
// It may run in a hidden tab, the only thing here that does: only a real press starts it, and while it runs there is always a Stop on screen.
// It only looks. It never asks Roblox to join before there is a seat.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-276.js (c276:9296-9440 poll loop `Hl`, UI copy c276:13429-14755)
import { h, hides, type Feature, type Start } from "../../../core";
import { ApiError, read, viewer } from "../../../core/net";
import { person } from "../../../core/lookups";
import { button, enter, mask, mount } from "../../../ui";
import { swap } from "../../../ui/flow.shared";
import { dock } from "../../../ui/toast.shared";
import { join, type JoinOptions } from "../public";
import { capacityOf, initial, isJoinable, nextDelayMs, parsePresence, reduce, statusLine, type Effect, type PresenceRes, type QEvent } from "./model";

export const feature: Feature = { on: "queueJoin.enabled", pages: ["profile"], when: "idle" };
const HEADER = ".profile-header-overlay";
const CSS = `.card{display:grid;gap:8px;margin:12px 0;padding:12px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.top{display:flex;align-items:center;gap:16px}.top>div{flex:1;min-width:0}.line{display:flex;align-items:center;gap:8px}
.dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--rx-emph)}`;

export const start: Start = async (ctx) => {
  const uid = ctx.page.id, me = viewer();
  if (!uid || !me || me === uid) return;
  // only a friend shows up in the server list that proves there is a seat
  const friend = await read(ctx, `https://friends.roblox.com/v1/users/${me}/friends/statuses?userIds=${uid}`, { private: true, parse: (raw) => {
    const list = (raw as { data?: unknown } | null)?.data;
    return Array.isArray(list) && list.some((r) => r?.id === uid && r.status === "Friends");
  } }).catch(() => false);
  if (!friend) return;
  const header = await ctx.find(HEADER, 10_000);
  if (ctx.signal.aborted) return;

  let state = initial(), name = "this player", known = false, where = "", timer: ReturnType<typeof setTimeout> | undefined, onScreen = true, pill: (() => void) | null = null;
  const queued = () => state.phase === "queued";
  const toggle = button({ label: "Queue to join", size: "s", onPress() { if (queued()) apply({ t: "cancel" }); else arm(); } });
  toggle.el.dataset["rx"] = "toggle";
  const dot = h("i", { class: "dot", "aria-hidden": "true" }), words = mask(h("span", { role: "status", "data-rx": "status" }), "friends"), line = h("div", { class: "line small", hidden: true }, dot, words), manual = h("div", { "data-rx": "notice", hidden: true });
  const host = h("section", { id: "rx-qj", "aria-label": "Queue to join" }), root = mount(host, { signal: ctx.signal, css: CSS });
  root.box.append(h("div", { class: "card" }, h("div", { class: "top" }, h("div", null, h("h3", null, "Queue to join"),
    h("div", { class: "muted small" }, "Checks your friend's server for up to an hour while this tab stays open. When a seat is free, it opens Roblox once.")), toggle.el), line, manual));

  // the notice that it runs, for when the card is not in view
  const stop = button({ label: "Stop", size: "s", onPress: () => apply({ t: "cancel" }) });
  const running = h("div", { id: "rx-qj-pill", style: { display: "flex", alignItems: "center", gap: "12px", padding: "8px 8px 8px 16px", borderRadius: "var(--rx-r3)", background: "var(--rx-surface-2)", boxShadow: "var(--rx-shadow-2)", color: "var(--rx-text-strong)" } }, "Queue to join is running", stop.el);
  function draw(): void {
    toggle.set({ label: queued() ? "Leave queue" : "Queue to join", pressed: queued() });
    const text = statusLine(state, name, hides("friends"));
    line.hidden = !text; dot.hidden = !queued();
    if (words.textContent !== text) { if (text && words.textContent) void swap(words, text, { from: "up" }); else words.textContent = text; }
    const show = queued() && !onScreen;
    if (show && !pill) pill = dock(running, "middle");
    if (!show && pill) { pill(); pill = null; }
  }
  const seen = new IntersectionObserver((l) => { onScreen = l.at(-1)!.isIntersecting; draw(); });
  seen.observe(host);

  const press = (placeId: number, jobId: string, how: JoinOptions["press"]) => join({ kind: "server", placeId, jobId }, { press: how, notice: { kind: "friend", title: where, names: known ? [name] : [] } });
  function act(e: Effect): void {
    if (e?.kind !== "launch") return;
    // The browser may want a fresh press by now: this link gives one.
    const link = h("a", { href: e.url, "data-rx": "manual" }, "Nothing happened? Click here to join.");
    ctx.on(link, "click", (ev) => { if (!ev.isTrusted || ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return; ev.preventDefault(); void press(e.placeId, e.gameId, ev); });
    manual.replaceChildren(link); manual.hidden = false;
    void press(e.placeId, e.gameId, "armed"); // reduce() gives this once per queue
  }
  function apply(e: QEvent): void {
    const [next, effect] = reduce(state, e);
    state = next;
    if (!queued()) clearTimeout(timer);
    draw(); act(effect);
  }
  function arm(): void {
    manual.hidden = true;
    apply({ t: "start", now: Date.now() });
    if (!known) void person(ctx, uid!).then((p) => { if (p) { name = p.displayName; known = true; draw(); } }, () => {});
    void check();
  }
  async function check(): Promise<void> {
    apply({ t: "tick", now: Date.now() });
    if (!queued()) return;
    // leaving and queueing again makes a new state: an answer for the old one does nothing
    const mine = state, now = { fresh: true, retry: false, hidden: true } as const;
    void enter(dot, { from: "scale" });
    let res: PresenceRes;
    try {
      const p = await read(ctx, "https://presence.roblox.com/v1/presence/users", { ...now, body: { userIds: [uid] }, parse: (raw) => parsePresence(raw, uid!) });
      if (mine !== state) return;
      where = p?.location ?? ""; res = { ok: true, presence: p };
      if (isJoinable(p)) res.capacity = await read(ctx, `https://games.roblox.com/v1/games/${p.placeId}/servers/Friend?limit=100`, { ...now, parse: (raw) => capacityOf((raw as { data?: unknown } | null)?.data, p.gameId, uid!) });
    } catch (e) { res = { ok: false, status: e instanceof ApiError ? e.status : 0 }; }
    if (ctx.signal.aborted || mine !== state) return;
    apply({ t: "presence", now: Date.now(), res });
    // a plain timer: ctx.after sleeps in a hidden tab
    if (queued()) timer = setTimeout(() => void check(), nextDelayMs(state, ctx.get("queueJoin.interval")) + Math.random() * 500);
  }
  ctx.undo(() => { clearTimeout(timer); seen.disconnect(); state = initial(); pill?.(); });
  ctx.watch(["streamer.preset", "streamer.p.friends"], draw);
  if (header) ctx.place(host, { at: HEADER, where: "after" }); else ctx.undo(dock(host, "left")); // no header: clear of the chat and other messages
};
