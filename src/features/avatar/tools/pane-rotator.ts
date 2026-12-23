// Which outfits the rotator goes through and how often. Picking saves the choice only. Start asks first; the runner is timed/rotator.feature.ts.
import { h } from "../../../core";
import { button } from "../../../ui";
import { emptyState, skeleton } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { confirm } from "../../../ui/window.shared";
import { SWITCHED, UNCHECKED } from "../api/avatar.shared";
import { intervalLabel, isRotationActive, MAX_ROTATION_OUTFITS, MIN_ROTATION_OUTFITS, nextRotationAt, ROTATION_INTERVALS, rotatorConfirmLines, toggleRotationOutfit, type RotatorState } from "../look/rotate";
import { freshViewer } from "../net";
import { changeRotator, readRotator, watchRotator } from "../timed/store.shared";
import { failed, picture } from "../view.shared";
import type { Pane } from "./panel";

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const pane: Pane = (ctx, d) => {
  const own = d.outfits, state = h("p", { role: "status", "data-rx": "rot-status" }), count = h("span", { class: "small muted" }), tiles = h("div", { class: "slots", role: "group", "aria-label": "Outfits to rotate" }, skeleton("box", { height: 160 })), foot = h("div");
  let s: RotatorState | null = null;
  const bad = (e: unknown) => d.say(e instanceof Error ? e.message : "This couldn't be saved. Try again.", "bad");
  const save = (change: (now: RotatorState) => Partial<RotatorState> | null) => changeRotator(d.uid, change).then((n) => { s = n; draw(); });
  const every = select({ label: "Change outfit", value: "60", choices: ROTATION_INTERVALS.map((m) => ({ value: String(m), label: intervalLabel(m) })), onChange: (v) => { save((now) => (isRotationActive(now) ? null : { intervalMinutes: Number(v) })).catch(bad); } });
  const go = button({ label: "Start rotating", kind: "primary", disabled: true, onPress: () => { void begin().catch(bad); } }), stop = button({ label: "Stop", kind: "danger", onPress: () => { save(() => ({ enabled: false, claim: null })).catch(bad); } });

  function draw(): void {
    if (!s) return;
    const now = s, on = isRotationActive(now), next = nextRotationAt(now), n = now.outfitIds.length;
    state.replaceChildren(h("b", null, on ? "On" : "Off"), " · ", on ? [`${intervalLabel(now.intervalMinutes)}, next change ${next && next > Date.now() ? clock(next) : "soon"}`, now.lastResult === "failed" ? "the last outfit couldn't be worn and was skipped" : now.lastOutfitName ? `last: ${now.lastOutfitName}` : ""].filter(Boolean).join(" · ") : "Nothing changes your avatar.");
    count.textContent = n < MIN_ROTATION_OUTFITS ? `Pick ${MIN_ROTATION_OUTFITS} to ${MAX_ROTATION_OUTFITS} outfits to start.` : `${n} outfits picked`;
    every.set({ value: String(now.intervalMinutes), disabled: on });
    go.el.hidden = on; stop.el.hidden = !on; go.set({ disabled: n < MIN_ROTATION_OUTFITS });
    if (own.next === "") return; // the list is not here yet
    // picked ones stay in the list, also when their page is not loaded
    const rows = [...own.rows, ...now.outfitIds.filter((id) => !own.rows.some((o) => o.id === id)).map((id) => ({ id, name: own.name(id) }))];
    tiles.replaceChildren(...(rows.length ? rows.map((o) => h("div", { class: "slot", "data-outfit": o.id }, picture(ctx, "users/outfits", o.id), button({ label: o.name, size: "s", wide: true, pressed: now.outfitIds.includes(o.id), disabled: on, onPress: () => { save((x) => (isRotationActive(x) ? null : { outfitIds: toggleRotationOutfit(x, o.id).outfitIds })).catch(bad); } }).el)) : [emptyState({ title: "No outfits yet", text: "Save two or more outfits to rotate between them." })]));
    foot.replaceChildren(...(own.next ? [button({ label: "Load more", onPress: () => { void load(true); } }).el] : []));
  }
  async function begin(): Promise<void> {
    if (!s) return;
    const { outfitIds, intervalMinutes } = s, same = (x: RotatorState) => x.outfitIds.join() === outfitIds.join() && x.intervalMinutes === intervalMinutes;
    if (!await confirm({ title: "Start the outfit rotator?", confirm: "Start", body: h("ul", null, rotatorConfirmLines(intervalMinutes, outfitIds.map(own.name), Date.now()).map((l) => h("li", null, l))) })) return;
    go.set({ busy: true });
    try {
      const who = await freshViewer(ctx);
      if (who !== d.uid) { d.say(who === undefined ? UNCHECKED : SWITCHED, "bad"); return; }
      // only what was agreed to
      await save((now) => (same(now) ? { enabled: true, userId: d.uid, lastRotatedAt: Date.now(), lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null } : null));
      if (!s.enabled) d.say("Your choice changed in another tab. Look again, then start.", "bad");
    } finally { go.set({ busy: false }); }
  }
  async function load(more: boolean): Promise<void> {
    try { await own.load(more); draw(); } catch (e) { if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load your outfits.", e, () => { void load(more); })); }
  }
  watchRotator(ctx, d.uid, (n) => { s = n; draw(); });
  const open = () => { readRotator(d.uid).then((n) => { s ??= n; draw(); }, () => { state.replaceChildren(failed("What you saved couldn't be read.", null, open)); }); };
  open();
  if (own.next === "") void load(false);
  return h("div", { class: "stack" }, state, h("p", { class: "small muted" }, "It wears your outfits one after another, only while a Roblox tab is open. Stop it here or on the badge on any page."), h("div", { class: "fields" }, every.el, count, h("div", null, go.el, stop.el)), tiles, foot);
};
