// "View in 3D" on profiles (/users/<id>/profile): own section under the profile header. Shows the player's current
// avatar, or a saved outfit when another Roxtra panel dispatches the event below. Everything goes through the shared
// lazily loaded viewer (content/view3d.js) and Roblox's 3D render route, so nothing is requested until a click.
//
// EVENT API (for the outfit gallery or any other Roxtra script in the page):
//   document.dispatchEvent(new CustomEvent("roxtra:view-outfit-3d", { detail: { outfitId: 24477597 } }));
// outfitId: a positive integer or digit string. The section opens (even if it was closed), loads
// avatar.roblox.com/v3/outfits/<id>/details, renders it in 3D and scrolls into view. Ignored when the setting is off.
import { ApiError, rbx } from "../shared/api";
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings } from "../shared/settingsCore";
import { Avatar3dError, outfitIdFrom, outfitToAvatar, plainNote, renderBody, type OutfitDetails3, type V2Avatar } from "../shared/avatar3d";
import { mountLazy, type ViewerHandle } from "../shared/view3dLoader";

export const OUTFIT_EVENT = "roxtra:view-outfit-3d";

const CSS = `
#rx-o3d{margin:12px 0;padding:12px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font:14px/1.4 var(--rx-font)}
#rx-o3d .rx-o3d-head{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
#rx-o3d strong{font-size:16px;color:var(--rx-text-strong)}
#rx-o3d .rx-o3d-sub{opacity:.7;font-size:13px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-o3d .rx-o3d-sp{flex:1}
#rx-o3d .rx-o3d-btn{cursor:pointer;border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit;border-radius:var(--rx-r3);padding:5px 12px;font:600 13px var(--rx-font)}
#rx-o3d .rx-o3d-btn:hover{border-color:var(--rx-emph)}
#rx-o3d .rx-o3d-stage{height:420px;border-radius:var(--rx-r3);margin-top:10px;position:relative;overflow:hidden;
 background:var(--rx-surface-3)}
#rx-o3d .rx-o3d-stage{opacity:1;transition:opacity var(--rx-dur-2) var(--rx-ease),display var(--rx-dur-2) allow-discrete}
#rx-o3d .rx-o3d-stage[hidden]{display:none;opacity:0;transition-duration:var(--rx-dur-1);transition-timing-function:var(--rx-ease-out)}
@starting-style{#rx-o3d .rx-o3d-stage{opacity:0}}
#rx-o3d .rx-o3d-note{margin-top:8px;font-size:12px;color:var(--rx-text-muted)}
#rx-o3d .rx-o3d-note:empty{display:none}
#rx-o3d .rx-o3d-load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:.7}
`;

const uid = Number(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/(\d+)\/profile/i.exec(location.pathname)?.[1]);
type Target = { kind: "current" } | { kind: "outfit"; id: string };

async function main() {
  if (!uid) return;
  const s = await loadSettings();
  if (!s["outfit3d.enabled"]) return;
  injectStyle("rx-o3d-css", CSS);

  let seq = 0, handle: ViewerHandle | null = null;
  const sub = h("span", { class: "rx-o3d-sub" });
  const stage = h("div", { class: "rx-o3d-stage", hidden: true });
  const note = h("div", { class: "rx-o3d-note", role: "status" });
  const viewBtn = h("button", { class: "rx-o3d-btn", type: "button", onclick: () => void show({ kind: "current" }) }, "View in 3D");
  const curBtn = h("button", { class: "rx-o3d-btn", type: "button", hidden: true, onclick: () => void show({ kind: "current" }) }, "Show current avatar");
  const closeBtn = h("button", { class: "rx-o3d-btn", type: "button", hidden: true, onclick: () => close() }, "Close");
  const root = h("section", { id: "rx-o3d" },
    h("div", { class: "rx-o3d-head" }, h("strong", null, "3D view"), sub, h("span", { class: "rx-o3d-sp" }), curBtn, viewBtn, closeBtn), stage, note);

  const close = () => {
    const my = ++seq, old = handle; handle = null;
    stage.hidden = true; note.textContent = ""; sub.textContent = ""; // the stage fades out (CSS); the viewer is torn down after the fade, not under it
    viewBtn.hidden = false; curBtn.hidden = true; closeBtn.hidden = true;
    setTimeout(() => { old?.destroy(); if (my === seq) stage.replaceChildren(); }, 200);
  };
  const fail = (my: number, text: string, retry?: () => void) => {
    if (my !== seq) return;
    handle?.destroy(); handle = null; stage.replaceChildren(); stage.hidden = true;
    viewBtn.hidden = false; curBtn.hidden = true; closeBtn.hidden = true; sub.textContent = ""; // back to the closed state; the button asks again
    note.replaceChildren(text, retry ? " " : "", retry ? h("button", { class: "rx-o3d-btn", type: "button", onclick: retry }, "Try again") : "");
  };

  async function show(t: Target) {
    const my = ++seq;
    handle?.destroy(); handle = null;
    viewBtn.hidden = true; closeBtn.hidden = false; curBtn.hidden = t.kind === "current";
    note.textContent = "";
    sub.textContent = t.kind === "current" ? "Current avatar" : "Saved outfit…";
    stage.hidden = false;
    stage.replaceChildren(h("div", { class: "rx-o3d-load" }, t.kind === "current" ? "Loading avatar…" : "Loading outfit…"));
    root.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
    try {
      let av: V2Avatar;
      if (t.kind === "current") {
        av = await rbx<V2Avatar>(`https://avatar.roblox.com/v2/avatar/users/${uid}/avatar`, { ttl: 300_000, retry429: false });
      } else {
        const d = await rbx<OutfitDetails3>(`https://avatar.roblox.com/v3/outfits/${t.id}/details`, { ttl: 600_000, retry429: false });
        if (my !== seq) return;
        sub.textContent = d.name ? `Outfit: ${d.name}` : "Saved outfit";
        av = outfitToAvatar(d);
      }
      if (my !== seq) return;
      const hdl = await mountLazy(stage, renderBody(av));
      if (my !== seq) { hdl.destroy(); return; }
      handle = hdl;
    } catch (e) {
      if (my !== seq) return;
      if (e instanceof ApiError && e.status === 429) { const w = Math.min(Math.max(e.retryAfter || 30, 5), 120); return fail(my, plainNote("rate", w), () => void show(t)); }
      if (e instanceof ApiError && e.status === 404) return fail(my, "Roblox could not find that avatar or outfit.");
      const err = e instanceof Avatar3dError ? e : new Avatar3dError("error");
      fail(my, plainNote(err.kind, err.retryAfter), err.kind === "error" ? () => void show(t) : undefined);
    }
  }

  window.addEventListener(OUTFIT_EVENT, (ev) => {
    const id = outfitIdFrom((ev as CustomEvent).detail);
    if (id) void show({ kind: "outfit", id });
  }, true); // capture on window: also sees events dispatched on document or any element, bubbling or not

  // Under the profile header (above the content blocks). Short-lived: waits for the hydrated profile, then keeps
  // itself attached if Roblox re-renders the container (one childList observer on the parent only, no subtree).
  const content = (await waitFor<HTMLElement>(".profile-content", 15000)) ?? (await waitFor<HTMLElement>(".profile-header-overlay", 3000));
  if (!content) return;
  const place = () => { if (!root.isConnected) (content.matches(".profile-content") ? content.insertAdjacentElement("beforebegin", root) : content.insertAdjacentElement("afterend", root)); };
  place();
  if (content.parentElement) new MutationObserver(place).observe(content.parentElement, { childList: true });
}
main();
