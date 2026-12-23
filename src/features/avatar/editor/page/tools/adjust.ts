// Move, turn or resize one worn accessory: with handles on the 3D figure, with sliders, or by typing. It all goes into the draft, within Roblox's limits.
import { h } from "../../../../../core";
import { button } from "../../../../../ui";
import { emptyState, segments, skeleton } from "../../../../../ui/flow.shared";
import { slider, textField } from "../../../../../ui/forms.shared";
import { AXES, canRefine, REFINE_DEFAULT, refineBounds, refineOf, withRefine, type Axis, type Refine } from "../../../look/refine";
import type { Rules, WAsset } from "../../../look/types";
import { failed, picture } from "../../../view.shared";
import type { Screen } from "../app";
import type { Place } from "../engine";
import { rulesNow } from "../now";

type Mode = "position" | "rotation" | "scale";
/** `unit`: how many of the shown number are one of Roblox's. */
const KINDS: Readonly<Record<Mode, { label: string; reset: string; names: readonly string[]; step: number; unit: number; sign: string }>> = {
  position: { label: "Move", reset: "Reset position", names: ["Left and right", "Up and down", "Forward and back"], step: 0.01, unit: 1, sign: "" },
  rotation: { label: "Turn", reset: "Reset rotation", names: ["Tilt", "Turn", "Roll"], step: 1, unit: 1, sign: "°" },
  scale: { label: "Resize", reset: "Reset size", names: ["Size"], step: 1, unit: 100, sign: "%" },
};
/** Red, green, blue for X, Y, Z, as 3D programs do. These shades stand out on light and on dark. */
const COLOR: Readonly<Record<Axis, string>> = { X: "#e5484d", Y: "#30a46c", Z: "#3e7bfa" };

/** Roblox counts these two the other way round from what the user sees. */
export const flip = (mode: Mode, a: Axis): 1 | -1 => mode === "position" && a !== "Y" ? -1 : 1;
export function along(from: Place, to: Place, dx: number, dy: number, long: number): number {
  const x = to.x - from.x, y = to.y - from.y, px = Math.hypot(x, y);
  return px < 8 ? 0 : (dx * x + dy * y) / (px * px) * long; // shorter: it points at the viewer, and one pixel would be a leap
}
export function around(ring: readonly Place[], at: Place, dx: number, dy: number): number {
  const n = ring.length - 1; // the last point is the first one again
  if (n < 3) return 0;
  let near = 0, best = Infinity, mx = 0, my = 0, size = 0;
  for (let i = 0; i < n; i++) { const p = ring[i]!, d = Math.hypot(p.x - at.x, p.y - at.y); mx += p.x / n; my += p.y / n; if (d < best) { best = d; near = i; } }
  for (const p of ring) size = Math.max(size, Math.hypot(p.x - mx, p.y - my));
  const a = ring[(near + n - 1) % n]!, b = ring[(near + 1) % n]!, turn = 4 * Math.PI / n, x = (b.x - a.x) / turn, y = (b.y - a.y) / turn, px = Math.hypot(x, y); // pixels for one radian, here
  return px < 1 || px < size * 0.15 ? 0 : (dx * x + dy * y) / (px * px) * 180 / Math.PI; // seen from its edge here: see along()
}

const tidy = (v: number, step: number): number => Math.round(Math.round(v / step) * step * 1e4) / 1e4 || 0; // || 0: never -0
const svg = (tag: "g" | "path" | "circle", o: Record<string, string | number>): SVGElement => { const el = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(o)) el.setAttribute(k, String(v)); return el; };

export const screen: Screen = (e, ctx, arg) => {
  const { store, stage } = e, root = h("div", { class: "form" }, skeleton("box", { height: 240 }));
  let id = typeof arg === "number" ? arg : 0, mode: Mode = "position", rules: Rules | null = null, built: string | null = null, strip: string | null = null, pick: (it: WAsset) => void = () => {}, draw = () => {}, place = () => {}, letGo = () => {};
  const handles = svg("g", {});
  stage.over.append(handles);

  const item = () => store.look.assets.find((a) => a.id === id);
  /** The number the user sees. */
  const shown = (r: Refine, a: Axis) => tidy(r[mode][a] * flip(mode, a) * KINDS[mode].unit, KINDS[mode].step);
  /** `null`: every axis, for the size and for Reset. */
  const changed = (it: WAsset, a: Axis | null, v: number): WAsset[] | null => {
    const now = refineOf(it), next = { ...now[mode] };
    for (const x of a ? [a] : AXES) next[x] = v * flip(mode, x) / KINDS[mode].unit || 0;
    if (AXES.every((x) => Math.abs(next[x] - now[mode][x]) < 1e-6)) return null;
    const r = withRefine(store.look.assets, it.id, { ...now, [mode]: next }, rules);
    return "error" in r ? null : r.assets;
  };
  const live = (a: Axis | null, v: number) => { const it = item(), assets = it && changed(it, a, v); if (assets) store.editLive({ assets }); };
  /** One undo step, or none when nothing is different from before the drag. */
  const commit = (a: Axis | null, v: number) => { store.drop(); const it = item(), assets = it && changed(it, a, v); if (assets) store.edit({ assets }); };

  // ── the handles ──
  const at = (p: Place) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  function grips(limit: (a: Axis, v: number) => number): void {
    handles.replaceChildren();
    place = () => {};
    if (mode === "scale") return;
    const turn = mode === "rotation", all = AXES.map((a) => {
      const line = svg("path", { fill: "none", stroke: COLOR[a], "stroke-width": 3, "stroke-linecap": "round" }), dot = turn ? null : svg("circle", { r: 6, fill: COLOR[a] }), hit = svg("path", { class: "hit", "stroke-linecap": "round" });
      hit.addEventListener("pointerdown", (ev) => {
        const p = ev as PointerEvent, it = item(), on = it && stage.handles(it.id);
        if (!p.isTrusted || p.button !== 0 || !it || !on) return;
        p.preventDefault(); p.stopPropagation(); // the camera stays where it is
        letGo();
        const box = stage.over.getBoundingClientRect(), from = shown(refineOf(it), a), ring = turn ? on.ring(a) : [], grab = { x: p.clientX - box.left, y: p.clientY - box.top }, end = new AbortController();
        let to = from;
        const stop = (keep: boolean) => { if (end.signal.aborted) return; end.abort(); letGo = () => {}; if (keep && to !== from) commit(a, to); else store.drop(); };
        const hear = (type: string, run: (m: PointerEvent) => void) => { hit.addEventListener(type, (m) => { if (m.isTrusted && (m as PointerEvent).pointerId === p.pointerId) run(m as PointerEvent); }, { signal: end.signal }); };
        letGo = () => stop(false);
        hit.setPointerCapture(p.pointerId);
        hear("pointermove", (m) => {
          const dx = m.clientX - p.clientX, dy = m.clientY - p.clientY;
          to = limit(a, tidy(from + (turn ? around(ring, grab, dx, dy) : along(on.origin, on[a], dx, dy, on.long)), KINDS[mode].step));
          if (to === from) store.drop(); else live(a, to);
        });
        hear("pointerup", () => stop(true)); hear("pointercancel", () => stop(false)); hear("lostpointercapture", () => stop(false));
      });
      return { a, line, dot, hit };
    });
    handles.append(...all.flatMap((x) => x.dot ? [x.line, x.dot] : [x.line]), ...all.map((x) => x.hit));
    place = () => {
      const on = stage.handles(id);
      handles.style.visibility = on ? "" : "hidden";
      for (const x of all) x.hit.style.pointerEvents = on ? "" : "none"; // the style sheet lets a hidden one catch the mouse
      if (on) for (const { a, line, dot, hit } of all) {
        const d = turn ? `M${on.ring(a).map(at).join("L")}` : `M${at(on.origin)}L${at(on[a])}`;
        line.setAttribute("d", d); hit.setAttribute("d", d);
        dot?.setAttribute("cx", on[a].x.toFixed(1)); dot?.setAttribute("cy", on[a].y.toFixed(1));
      }
    };
    place();
  }

  // ── the panel ──
  function build(items: readonly WAsset[]): void {
    let it = items[0]!;
    const fields = h("div", { class: "form" }), kind = segments<Mode>({ label: "What to change", value: mode, choices: (Object.keys(KINDS) as Mode[]).map((k) => ({ value: k, label: KINDS[k].label })), onChange: (m) => { mode = m; stage.engine?.recentre(); fill(); } });
    function fill(): void {
      letGo();
      const k = KINDS[mode], bounds = refineBounds(rules, it.assetType.name)[mode], one = mode === "scale";
      const limits = (a: Axis): [number, number] => {
        const ends = (one ? AXES : [a]).map((x) => bounds[x].map((v) => v * flip(mode, x) * k.unit).sort((p, q) => p - q));
        return [tidy(Math.max(...ends.map((x) => x[0]!)), 1e-4), tidy(Math.min(...ends.map((x) => x[1]!)), 1e-4)];
      };
      const limit = (a: Axis, v: number) => { const [lo, hi] = limits(a); return Math.min(hi, Math.max(lo, v)); };
      const rows = k.names.map((name, i) => {
        const a = AXES[i]!, axis = one ? null : a, [min, max] = limits(a), value = () => { const now = item(); return now ? shown(refineOf(now), a) : 0; };
        let typing = false;
        const bar = slider({ label: name, min, max, step: k.step, value: value(), format: (v) => `${v || 0}${k.sign}`, onInput: (v) => live(axis, v), onChange: (v) => commit(axis, v) });
        const box = textField({ label: `${name}, exact`, hideLabel: true, type: "number", value: String(value()), onInput: () => { typing = true; box.set({ error: null }); }, onSubmit: () => take() });
        const take = () => {
          if (!typing || ctx.signal.aborted) return;
          typing = false;
          const words = box.input.value.trim().replace(",", "."), n = Number(words);
          if (!words || !Number.isFinite(n)) return box.set({ error: "Type a number" });
          commit(axis, limit(a, tidy(n, k.step)));
          box.set({ value: String(value()), error: n < min || n > max ? `${min} to ${max}` : null });
        };
        box.input.addEventListener("change", (ev) => { if (ev.isTrusted) take(); });
        const row = h("div", { class: "axis" }, bar.el, box.el);
        if (!one) row.style.setProperty("--rx-emph", COLOR[a]);
        return { row, draw: () => { const v = value(); bar.set({ value: v }); if (!typing && box.input.value !== String(v)) box.set({ value: String(v), error: null }); } };
      });
      draw = () => { for (const r of rows) r.draw(); };
      fields.replaceChildren(...rows.map((r) => r.row), h("div", { class: "actions" }, button({ label: k.reset, kind: "quiet", onPress: () => commit(null, REFINE_DEFAULT[mode].X * k.unit) }).el));
      grips(limit);
    }
    const name = h("h3"), minis = items.map((a) => {
      const b = h("button", { type: "button", class: "mini", title: a.name, "aria-label": a.name }, picture(ctx, "assets", a.id));
      b.addEventListener("click", (ev) => { if (ev.isTrusted && a.id !== id) { id = a.id; refresh(); } });
      return b;
    });
    pick = (x) => { it = x; name.textContent = x.name; minis.forEach((b, i) => b.setAttribute("aria-pressed", String(items[i]!.id === x.id))); fill(); };
    root.replaceChildren(h("div", { class: "cats", role: "group", "aria-label": "Item", style: { padding: "0" } }, minis), name, kind.el, fields);
  }
  function refresh(): void {
    if (!rules) return;
    const items = store.look.assets.filter((a) => canRefine(rules, a.assetType.id)), it = items.find((a) => a.id === id) ?? items[0], all = items.map((a) => a.id).join(), key = `${it?.id} ${all}`;
    if (key === built) return draw(); // new fields would end a drag
    built = key; letGo(); draw = () => {};
    if (it) { id = it.id; if (all !== strip) { strip = all; build(items); } return pick(it); } // another item of the same strip: the pressed one keeps the focus
    strip = null; place = () => {}; handles.replaceChildren();
    root.replaceChildren(emptyState({ title: "Nothing to adjust", text: "Hats and other accessories can be moved, turned and resized. Put one on first." }));
  }

  const load = async (): Promise<void> => {
    try { rules = e.rules ?? await rulesNow(ctx); } catch (x) { if (!ctx.signal.aborted) root.replaceChildren(failed("Couldn't load what can be adjusted.", x, () => { root.replaceChildren(skeleton("box", { height: 240 })); void load(); })); return; }
    if (!ctx.signal.aborted) refresh();
  };
  void load();
  store.on(refresh, ctx.signal);
  void stage.started.then((engine) => { if (!ctx.signal.aborted) { ctx.undo(engine.onFrame(() => place())); place(); } }, () => {}); // without 3D the rest still works
  ctx.undo(() => { letGo(); store.drop(); handles.remove(); });
  return root;
};
