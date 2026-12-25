// A screenshot studio: pose, camera, light and background, then a square picture as a file. Nothing of it touches the avatar or Roblox.
import { h } from "../../../../../core";
import { button } from "../../../../../ui";
import { disclosure, emptyState, segments, skeleton } from "../../../../../ui/flow.shared";
import { select } from "../../../../../ui/float.shared";
import { colorField, slider, textField, toggle } from "../../../../../ui/forms.shared";
import { iPlay } from "../../../../../ui/icons";
import { parseRefs } from "../../../look/refs";
import type { Editor, Screen } from "../app";
import type { Engine, Play, Studio } from "../engine";
import { saveFile, shotName } from "../file";
import { part } from "../life";
import { label, R15, R6 } from "./play";

type Source = "avatar" | "emote" | "file";
type FileType = "png" | "jpeg" | "webp";
type Values = Pick<typeof import("../engine"), "SUN" | "MOON" | "BACK">;
/** Both made by Roblox and free, so they play for everyone: the emote Shrug, and the cheer every R15 body has. */
const EXAMPLE = { emote: 3576968026, file: 507770677 } as const;

export const screen: Screen = (e, ctx) => {
  const root = h("div", { class: "form" }, skeleton("box", { height: 320 })); let own = part(ctx);
  e.stage.on3D((engine) => {
    own.end(); const life = (own = part(ctx)).ctx; // a new engine knows nothing of what was set in the last one
    if (!engine) root.replaceChildren(emptyState({ title: "Screenshots need the 3D view", text: "3D isn't running right now. This opens when it is back." }));
    else void import("../engine").then((values) => { if (!life.signal.aborted) root.replaceChildren(...studio(e, life, engine, values)); });
  }, ctx.signal);
  return root;
};

function studio(e: Editor, ctx: Parameters<Screen>[1], engine: Engine, { SUN, MOON, BACK }: Values): HTMLElement[] {
  const { store, stage } = e, section = (title: string, ...kids: (HTMLElement | null)[]) => h("section", null, h("h3", null, title), ...kids);
  let scene: Studio = { fov: engine.lens, sun: { color: "#ffffff", power: SUN }, moon: { color: "#ffffff", power: MOON }, ambient: true, shadow: true, clear: false, back: BACK[e.hello.theme === "dark" ? "dark" : "light"] };
  const put = (p: Partial<Studio>) => { scene = { ...scene, ...p }; engine.studio(scene); };

  // ── pose ──
  let source: Source = "avatar", body = store.look.type, held = false, last = -1;
  const from = h("div"), pause = button({ label: "Pause", onPress: () => { engine.hold(!engine.held); follow(); } });
  const moment = slider({ label: "Moment", min: 0, max: 100, value: 0, format: (v) => `${v}%`, onInput: (v) => { engine.seek(v / 100); follow(); } });
  /** After each drawn frame. While paused the slider stays where the user put it. */
  function follow(): void {
    if (engine.held !== held) { held = engine.held; pause.set({ label: held ? "Play" : "Pause", icon: held ? iPlay : null }); }
    const now = Math.round(engine.time() * 100);
    if (!held && now !== last) { last = now; moment.set({ value: now }); }
  }
  const play = (what: Play) => { stage.act(what, store.look.type); follow(); };
  function choose(): void {
    if (source === "avatar") {
      const list = select({ label: "Animation", value: "idle", choices: (body === "R6" ? R6 : R15).map((a) => ({ value: a, label: label(a) })), onChange: (v) => { list.set({ value: v }); play({ move: v }); } });
      from.replaceChildren(list.el);
      return play({ move: "idle" });
    }
    const kind = source, show = (n: number) => play(kind === "emote" ? { emote: n } : { file: n }), start = (v: string) => { was = v; const ref = parseRefs(v)[0]; if (ref?.kind !== "asset") return box.set({ error: "Paste a link or an ID" }); box.set({ error: null }); show(ref.id); };
    let was = String(EXAMPLE[kind]);
    const box = textField({ label: "Link or ID", value: was, onSubmit: start });
    box.input.addEventListener("change", (ev) => { if (ev.isTrusted && box.input.value !== was) start(box.input.value); }); // Enter has already started it
    from.replaceChildren(box.el);
    show(EXAMPLE[kind]);
  }

  // ── light ──
  const most = Math.max(SUN, MOON) * 3; // far too bright, for who wants that
  const light = (which: "sun" | "moon", title: string, normal: number) => {
    const set = (p: Partial<Studio["sun"]>) => put({ [which]: { ...scene[which], ...p } });
    return h("section", { role: "group", "aria-label": title }, h("h4", null, title), h("div", { class: "small muted" }, "Color"), colorField({ label: "Color", value: scene[which].color, onChange: (color) => set({ color }) }).el,
      slider({ label: "Strength", min: 0, max: most, step: most / 300, value: normal, format: (v) => `${Math.round(v / normal * 100)}%`, onInput: (power) => set({ power }) }).el,
      h("div", { class: "actions" }, button({ label: "Shine from the camera", onPress: () => engine.aim(which, true) }).el, button({ label: "Put back", kind: "quiet", onPress: () => engine.aim(which, false) }).el));
  };

  // ── file ──
  let type: FileType = "png", size = 1024;
  const warn = h("p", { class: "small muted", role: "status" }), check = () => { warn.textContent = type === "jpeg" && scene.clear ? "A jpeg can't be see-through. Use png or webp." : ""; };
  const save = button({ label: "Save the picture", onPress: () => take() });
  async function take(): Promise<void> {
    const px = size, as = type;
    save.set({ busy: true });
    try { saveFile(shotName(new Date(), as), await engine.shot(px, as)); e.say("The picture is in your downloads", "good"); }
    catch (x) { e.oops(px === 4096 ? "Your graphics card couldn't make a picture this big. Try a smaller one." : "The picture couldn't be made.", x); } finally { save.set({ busy: false }); }
  }

  put({});
  choose();
  ctx.undo(engine.onFrame(follow));
  store.on(() => { if (store.look.type === body) return; body = store.look.type; if (source === "avatar") choose(); }, ctx.signal); // R6 has other movements
  ctx.undo(() => {
    if (e.ctx.signal.aborted) return; // the whole editor closes, 3D too
    engine.stare(false); engine.aim("sun", false); engine.aim("moon", false); engine.studio(null);
    stage.act({ move: "idle" }, store.look.type);
  });
  return [
    section("Pose", segments<Source>({ label: "Pose", value: source, choices: [{ value: "avatar", label: "Avatar" }, { value: "emote", label: "Emote" }, { value: "file", label: "Animation ID" }], onChange: (v) => { source = v; choose(); } }).el, from, h("div", { class: "actions" }, pause.el), moment.el,
      h("div", { class: "actions" }, button({ label: "Look at the camera", onPress: () => engine.stare(true) }).el, button({ label: "Look ahead", kind: "quiet", onPress: () => engine.stare(false) }).el)),
    section("Camera", slider({ label: "Field of view", min: 10, max: 100, value: engine.lens, format: (v) => `${v}°`, onInput: (fov) => put({ fov }) }).el, h("p", { class: "small muted" }, "Drag to turn the avatar, drag with the right button to move the camera, hold Shift to slide it, scroll to zoom.")),
    section("Background", colorField({ label: "Background", value: scene.back, onChange: (back) => put({ back }) }).el, toggle({ label: "See-through background", checked: false, onChange: (clear) => { put({ clear }); check(); } }).el, toggle({ label: "Shadow on the floor", checked: true, onChange: (shadow) => put({ shadow }) }).el),
    disclosure({ label: "Light", body: h("div", { class: "form" }, toggle({ label: "Light from everywhere", checked: true, onChange: (ambient) => put({ ambient }) }).el, light("sun", "Main light", SUN), light("moon", "Second light", MOON)) }).el,
    section("File", segments<FileType>({ label: "Type", value: type, choices: (["png", "jpeg", "webp"] as const).map((v) => ({ value: v, label: v })), onChange: (v) => { type = v; check(); } }).el,
      segments({ label: "Size", value: "1024", choices: [{ value: "1024", label: "1K" }, { value: "2048", label: "2K" }, { value: "4096", label: "4K" }], onChange: (v) => { size = Number(v); } }).el),
    h("div", { class: "actions keep" }, warn, save.el),
  ];
}
