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
  let now: { v: ViewerHandle; box: HTMLElement; key: string } | null = null, want: Look | null = null, turn = 0, stop: (() => void) | null = null, cam: PreviewCam | null = o.opts?.camera ?? null;
  bar.style.visibility = "hidden";
  const wait = (on: boolean) => { bar.style.visibility = on ? "visible" : "hidden"; };
  async function draw(): Promise<void> {
    const look = want, mine = ++turn;
    if (!look) return;
    const body = renderBody(lookToV2(look)), key = definitionKey(body);
    if (now?.key === key) { wait(false); note.textContent = ""; return; }
    wait(true); note.textContent = "";
    const box = h("div", { style: { position: "absolute", inset: "0" } });
    let v: ViewerHandle | null = null;
    try {
      const api = await loadViewer();
      if (mine !== turn || ctx.signal.aborted) return;
      stage.append(box);
      away(box, !!now);
      v = api.mountViewer(ctx, box, body, { ...o.opts, rateLimitUi: false, camera: cam, orbit: now?.v.orbit() ?? null });
      await v.ready;
      if (mine !== turn) { v.destroy(); box.remove(); return; }
      const old = now;
      now = { v, box, key }; away(box, false);
      void enter(box, { from: "fade" });
      if (old) void exit(old.box, { to: "fade" }).then(() => old.v.destroy());
      wait(false);
    } catch (e) {
      v?.destroy(); box.remove();
      if (mine !== turn || ctx.signal.aborted) return;
      const err = asAvatar3dError(e);
      wait(false); note.replaceChildren(failed(plainNote(err.kind, err.retryAfter), null, () => void draw()));
    }
  }
  return { el, camera(c) { cam = c; now?.v.setCamera(c); }, show(l) { want = l; stop?.(); stop = ctx.after(now ? WAIT : 0, () => { void draw(); }); } };
}
