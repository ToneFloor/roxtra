// The page's side of the 3D frame: puts it into the page, hands it one port, and talks in plain messages. The frame can only draw.
import { h, type Ctx } from "../../../core";
import { isStill } from "../../../ui";
import type { Stage } from "../staged/state";
import { modeKind, type Camera, type Drawing, type FromFrame, type Options, type PictureType, type Scene, type ToFrame } from "./wire";
import type { Tool } from "../staged/model";

export const HOST_CSS = `.frame{position:relative;width:100%;aspect-ratio:1;max-height:min(62vh,720px);border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-3)}
.frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0;opacity:0;transition:opacity var(--rx-dur-3) var(--rx-ease);color-scheme:normal}.frame.on iframe{opacity:1}
.frame>.pic{position:absolute;inset:0;aspect-ratio:auto;background:none;transition:opacity var(--rx-dur-3) var(--rx-ease)}.frame.on>.pic{opacity:0;pointer-events:none}
.frame>.note{position:absolute;inset:auto 8px 8px;margin:0;text-align:center;font-size:12px;color:var(--rx-text-muted);pointer-events:none}.frame>.note:empty{display:none}
.frame:fullscreen{max-height:none;aspect-ratio:auto;border-radius:0}`;
export const drawingOf = (s: Stage): Drawing | null => s.rest.type && s.rest.colors && s.rest.scales ? { type: s.rest.type, assets: s.draft, colors: s.rest.colors, scales: s.rest.scales, background: s.rest.background ?? 0 } : null;

export type Frame = ReturnType<typeof makeFrame>;
/** `still`: a 2D picture that shows until the first frame is drawn. */
export function makeFrame(ctx: Ctx, s: Stage, tool: Tool, options: Options, still: HTMLElement, on: { fail(why: string): void; away(on: boolean): void }) {
  const note = h("p", { class: "note", role: "status" }, "Loading the 3D preview…"), iframe = h("iframe", { title: "3D preview of your avatar", src: chrome.runtime.getURL("avatar/page/index.html") }), el = h("div", { class: "frame" }, still, iframe, note);
  const files = new Map<number, (b: Blob | null) => void>();
  /** The last order of each kind. The frame starts over when Roblox moves our box, and gets them again. */
  const last = new Map<ToFrame["t"], ToFrame>([["start", { t: "start", options }]]);
  let port: MessagePort | null = null;
  let n = 0, drawn = false, shown = "", anim = "idle", turned: ((yaw: number, distance: number) => void) | null = null;
  const send = (m: ToFrame) => {
    if (m.t === "options") last.set("start", { t: "start", options: m.options }); else if (m.t === "look" || m.t === "anim" || m.t === "camera" || m.t === "scene" || m.t === "lines") last.set(m.t, m);
    port?.postMessage(m);
  };
  const ask = (m: (id: number) => ToFrame, ms: number) => new Promise<Blob | null>((ok) => { const id = ++n, done = (b: Blob | null) => { files.delete(id); ok(b); }; files.set(id, done); ctx.after(ms, () => done(null)); send(m(id)); });
  // The page can read this message, but it holds nothing; only the frame gets the port. A page that took it could draw a doll, no more.
  iframe.addEventListener("load", () => {
    const { port1, port2 } = new MessageChannel();
    port?.close(); port = port1; port.onmessage = hear;
    iframe.contentWindow?.postMessage("rx-avatar", "*", [port2]);
    for (const m of last.values()) port.postMessage(m);
  });
  const hear = ({ data }: MessageEvent<FromFrame>) => {
    switch (data.t) {
      case "drawn": drawn = true; note.textContent = ""; el.classList.add("on"); break;
      case "fail": on.fail(String(data.why).slice(0, 200)); break;
      case "trouble": if (drawn || data.text) note.textContent = data.text ? String(data.text).slice(0, 200) : ""; break;
      case "off": on.away(data.on); break;
      case "turn": turned?.(data.yaw, data.distance); break;
      case "file": files.get(data.n)?.(data.file instanceof Blob ? data.file : null); break;
    }
  };
  ctx.undo(() => { port?.close(); for (const f of [...files.values()]) f(null); });
  ctx.after(30_000, () => { if (!drawn) on.fail("The 3D preview took too long."); });
  const handles = () => send({ t: "lines", id: s.sel, kind: modeKind[tool.mode] });
  let sel = 0, asked = false;
  /** A slider sends many changes a second: the last one of each frame counts. */
  function show(): void {
    if (s.sel !== sel) { sel = s.sel; handles(); }
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      const d = drawingOf(s), key = JSON.stringify(d);
      if (d && key !== shown) { shown = key; send({ t: "look", look: d }); }
    });
  }
  s.watch(show);
  return {
    el, handles, send,
    canMove: () => true,
    get drawn() { return drawn; },
    playing: () => anim,
    /** R6 has no run, no swim, and dances of its own. */
    play(name: string): void {
      anim = name;
      const e = /^emote\.(\d+)$/.exec(name), old = s.rest.type === "R6";
      send({ t: "anim", name: old && e ? `dance${(Number(e[1]) % 3) + 1}` : old && /^(run|swim)$/.test(name) ? "walk" : name });
    },
    options: (o: Omit<Options, "still">) => send({ t: "options", options: { ...o, still: isStill() } }),
    camera: (camera: Camera, turn: typeof turned = null) => { turned = turn; send({ t: "camera", camera }); },
    scene: (scene: Scene | null) => send({ t: "scene", scene }),
    /** What is on screen as a file. null: it did not work. */
    shot: (size: number, type: PictureType) => ask((id) => ({ t: "shot", n: id, size, type }), 60_000),
    /** Another look, drawn beside this one. */
    picture: (look: Drawing, size: number) => ask((id) => ({ t: "picture", n: id, look, size }), 45_000),
  };
}
