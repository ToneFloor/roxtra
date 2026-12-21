// Adapted from RoAvatar (GPL-3.0) src/react/gpose.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// Screenshot studio: pose, camera, light, background, and a file up to 4096 pixels. Everything goes back when you leave.
import { h } from "../../../../../core";
import { button, iconButton } from "../../../../../ui";
import { disclosure, emptyState, segments, skeleton } from "../../../../../ui/flow.shared";
import { select } from "../../../../../ui/float.shared";
import { colorField, slider, textField, toggle } from "../../../../../ui/forms.shared";
import { iPlay } from "../../../../../ui/icons";
import { parseRefs } from "../../../look/refs";
import type { Screen } from "../app";
import { BACK, MOON, SUN, type Engine, type Studio } from "../engine";
import { saveFile, shotName } from "../file";
import { label, R15, R6 } from "./play";

type From = "avatar" | "emote" | "id";
const HELLO = 3576686446, ANIMATION = 17684049321;
const PAUSE = "M8 5v14M16 5v14";
export const screen: Screen = (e, ctx) => {
  const el = h("div", { class: "form" }, skeleton("box", { height: 240 }));
  void e.stage.started.then((g) => { if (!ctx.signal.aborted) el.replaceChildren(...build(g)); }, () => { if (!ctx.signal.aborted) el.replaceChildren(emptyState({ title: "Screenshots need the 3D view", text: "3D could not start in this browser." })); });
  function build(g: Engine): HTMLElement[] {
    const s: Studio = { fov: 70, sun: { color: "#ffffff", power: SUN }, moon: { color: "#ffffff", power: MOON }, ambient: true, shadow: true, clear: false, back: e.hello.theme === "light" ? BACK.light : BACK.dark }, put = () => g.studio({ ...s, sun: { ...s.sun }, moon: { ...s.moon } });
    put();
    ctx.undo(() => { g.studio(null); g.play("idle"); });
    // pose
    const run = iconButton({ icon: PAUSE, label: "Pause", kind: "normal", onPress: () => { g.hold(!g.held); sync(); } }), sync = () => run.set({ icon: g.held ? iPlay : PAUSE, label: g.held ? "Play" : "Pause" });
    const time = slider({ label: "Moment", min: 0, max: 1, step: 0.001, value: 0, format: (v) => `${Math.round(v * 100)}%`, onInput: (v) => { g.seek(v); sync(); }, onChange: (v) => { g.seek(v); sync(); } });
    let shown = -1;
    ctx.undo(g.onFrame(() => { const t = g.held ? shown : g.time(); if (Math.abs(t - shown) > 0.004) { shown = t; time.set({ value: t }); } }));
    const from = h("div"), id = textField({ label: "Link or id", value: "", onSubmit: (v) => { const n = Number(/^\s*\d+\s*$/.test(v) ? v : parseRefs(v)[0]?.id); if (!Number.isSafeInteger(n) || n <= 0) return id.set({ error: "Paste a link or an id." }); id.set({ error: null }); g.play(`${kind === "emote" ? "emote" : "id"}.${n}`); sync(); } });
    let kind: From = "avatar";
    const show = () => {
      if (kind === "avatar") { const all = e.store.look.type === "R6" ? R6 : R15; from.replaceChildren(select({ label: "Animation", value: "idle", choices: all.map((v) => ({ value: v, label: label(v) })), onChange: (v) => { g.play(v); sync(); } }).el); g.play("idle"); }
      else { const n = kind === "emote" ? HELLO : ANIMATION; id.set({ value: String(n), error: null }); from.replaceChildren(id.el); g.play(`${kind === "emote" ? "emote" : "id"}.${n}`); }
      sync();
    };
    const source = segments<From>({ label: "Pose", value: kind, choices: [{ value: "avatar", label: "Avatar" }, { value: "emote", label: "Emote" }, { value: "id", label: "Animation id" }], onChange: (v) => { kind = v; show(); } });
    show();
    // light
    const lamp = (name: "sun" | "moon", text: string, first: number) => h("section", null, h("h3", null, text), colorField({ label: "Colour", value: s[name].color, onChange: (v) => { s[name].color = v; put(); } }).el,
      slider({ label: "Strength", min: 0, max: 10, step: 0.1, value: first, format: (v) => v.toFixed(1), onInput: (v) => { s[name].power = v; put(); }, onChange: (v) => { s[name].power = v; put(); } }).el,
      h("div", { class: "actions" }, button({ label: "Shine from the camera", size: "s", onPress: () => g.aim(name, true) }).el, button({ label: "Put back", size: "s", kind: "quiet", onPress: () => g.aim(name, false) }).el));
    const back = colorField({ label: "Background", value: s.back, onChange: (v) => { s.back = v; put(); } });
    // file
    let type: "png" | "jpeg" | "webp" = "png", size: "1024" | "2048" | "4096" = "1024";
    const clear = toggle({ label: "See-through background", checked: false, onChange: (v) => { s.clear = v; hint(); put(); } }), note = h("p", { class: "small muted" }), hint = () => { note.textContent = s.clear && type === "jpeg" ? "A jpeg can't be see-through. Use png or webp." : ""; };
    const go = button({ label: "Save the picture", onPress: () => { go.set({ busy: true }); g.shot(Number(size), type).then((b) => { saveFile(shotName(new Date(), type), b); e.say("The picture is in your downloads.", "good"); }, (x: unknown) => e.oops(size === "4096" ? "Your graphics card could not make a picture this big. Try a smaller one." : "The picture could not be made.", x)).finally(() => go.set({ busy: false })); } });
    return [
      h("section", null, h("h3", null, "Pose"), source.el, from, h("div", { class: "axis", style: { gridTemplateColumns: "auto minmax(0,1fr)" } }, run.el, time.el), h("div", { class: "actions" }, button({ label: "Look at the camera", size: "s", onPress: () => g.stare(true) }).el, button({ label: "Look ahead", size: "s", kind: "quiet", onPress: () => g.stare(false) }).el)),
      h("section", null, h("h3", null, "Camera"), slider({ label: "Field of view", min: 20, max: 120, step: 1, value: 70, format: (v) => `${v}°`, onInput: (v) => { s.fov = v; put(); }, onChange: (v) => { s.fov = v; put(); } }).el, h("p", { class: "small muted" }, "Drag to turn, scroll to zoom, hold the right button to move sideways.")),
      h("section", null, h("h3", null, "Background"), back.el, clear.el, toggle({ label: "Shadow on the floor", checked: true, onChange: (v) => { s.shadow = v; put(); } }).el),
      disclosure({ label: "Light", body: () => h("div", { class: "form" }, toggle({ label: "Light from everywhere", checked: s.ambient, onChange: (v) => { s.ambient = v; put(); } }).el, lamp("sun", "Sun", SUN), lamp("moon", "Moon", MOON)) }).el,
      h("section", null, h("h3", null, "File"), h("div", { class: "fields" }, segments({ label: "Type", value: type, choices: [{ value: "png", label: "png" }, { value: "jpeg", label: "jpeg" }, { value: "webp", label: "webp" }], onChange: (v) => { type = v; hint(); } }).el,
        segments({ label: "Size", value: size, choices: [{ value: "1024", label: "1K" }, { value: "2048", label: "2K" }, { value: "4096", label: "4K" }], onChange: (v) => { size = v; } }).el), note, h("div", { class: "actions" }, go.el)),
    ];
  }
  return el;
};
