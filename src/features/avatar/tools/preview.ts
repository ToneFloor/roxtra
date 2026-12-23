// A look in 3D that follows your edits. Roblox builds each model and limits how often, so it waits until you stop, asks once per look, and the
// old model stays until the new one is there.
import { h, type Ctx } from "../../../core";
import { enter, exit } from "../../../ui";
import { progress } from "../../../ui/flow.shared";
import { lookToV2 } from "../look/groups";
import type { Look } from "../look/types";
import { loadViewer } from "../public";
import { asAvatar3dError, definitionKey, plainNote, renderBody } from "../viewer/model.shared";
import { away, failed } from "../view.shared";
import type { PreviewCam, ViewerHandle, ViewerOpts } from "../viewer/types";

const WAIT = 400;
export type Preview = { readonly el: HTMLElement; show(l: Look | null): void; camera(c: PreviewCam | null): void };
/** null when "3D preview" is off. */
export function preview(ctx: Ctx, o: { height?: number; opts?: ViewerOpts } = {}): Preview | null {
  if (!ctx.get("avatar.studio3d")) return null;
  const stage = h("div", { style: { position: "relative", height: `${o.height ?? 320}px`, borderRadius: "var(--rx-r3)", overflow: "hidden", background: "var(--rx-surface-2)" } });
  const bar = progress({ label: "Roblox is building the model", value: null }).el, note = h("div", { class: "small muted", role: "status" }), el = h("div", { class: "stack", "data-rx": "preview" }, stage, h("p", { class: "small muted" }, "Preview only: nothing changes on Roblox."), bar, note);
  type Model = { v: ViewerHandle; box: HTMLElement; key: string };
  let now: Model | null = null, next: Model | null = null /* on its way */, want: Look | null = null, turn = 0, stop: (() => void) | null = null, cam: PreviewCam | null = o.opts?.camera ?? null;
  bar.style.visibility = "hidden";
  const wait = (on: boolean) => { bar.style.visibility = on ? "visible" : "hidden"; };
  const drop = (m: Model | null) => { m?.v.destroy(); m?.box.remove(); };
  async function draw(): Promise<void> {
    const body = want && renderBody(lookToV2(want)), key = body && definitionKey(body);
    if (next && next.key === key) return;
    const mine = ++turn;
    drop(next); next = null; // nobody waits for that one any more, and Roblox builds one after the other
    if (!body || !key) return;
    if (now?.key === key) { wait(false); note.textContent = ""; return; }
    wait(true); note.textContent = "";
    const box = h("div", { style: { position: "absolute", inset: "0" } });
    try {
      const api = await loadViewer();
      if (mine !== turn || ctx.signal.aborted) return;
      stage.append(box);
      away(box, !!now);
      const m = next = { v: api.mountViewer(ctx, box, body, { ...o.opts, rateLimitUi: false, camera: cam, orbit: now?.v.orbit() ?? null }), box, key };
      await m.v.ready;
      if (mine !== turn) return;
      const old = now;
      now = m; next = null; away(box, false);
      void enter(box, { from: "fade" });
      if (old) void exit(old.box, { to: "fade" }).then(() => old.v.destroy());
      wait(false);
    } catch (e) {
      if (mine !== turn || ctx.signal.aborted) return;
      drop(next); next = null;
      const err = asAvatar3dError(e);
      wait(false); note.replaceChildren(failed(plainNote(err.kind, err.retryAfter), null, () => void draw()));
    }
  }
  return { el, camera(c) { cam = c; now?.v.setCamera(c); next?.v.setCamera(c); }, show(l) { want = l; stop?.(); stop = ctx.after(turn ? WAIT : 0, () => { void draw(); }); } };
}
