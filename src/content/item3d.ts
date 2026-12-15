// 3D preview on item pages (/catalog/<id>): a "3D" pill on the item thumbnail opens a viewer over the picture that shows
// the item worn on a plain mannequin or on the viewer's own avatar (this item replaces the worn item of the same kind).
// Everything is on click: no render request is made until the pill is pressed, results are cached per avatar definition
// for the visit (in the shared viewer module), and Roblox's 429 on the render route shows a countdown with a Try again button.
import { ApiError, rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings } from "../shared/settingsCore";
import { Avatar3dError, buildItemAvatar, plainNote, previewable, renderBody, type V2Avatar } from "../shared/avatar3d";
import { mountLazy, type ViewerHandle } from "../shared/view3dLoader";

const CSS = `
.rx-i3d-pill{position:absolute;left:8px;top:8px;z-index:7;cursor:pointer;border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.45));background:var(--color-surface-100,rgba(255,255,255,.85));color:var(--color-content-emphasis,#222);border-radius:999px;padding:3px 12px;font:700 12px system-ui,sans-serif;letter-spacing:.03em}
.rx-i3d-pill:hover{border-color:var(--color-selection-start,#335fff)}
.rx-i3d-ov{position:absolute;inset:0;z-index:6;overflow:hidden;background:var(--color-surface-100,#f2f2f5)}
.rx-i3d-ov[hidden]{display:none}
.rx-i3d-ov .rx-i3d-stage{position:absolute;inset:0}
.rx-i3d-top{position:absolute;left:8px;right:8px;top:8px;display:flex;gap:8px;align-items:center;justify-content:flex-end;z-index:2;pointer-events:none}
.rx-i3d-top>*{pointer-events:auto}
.rx-i3d-seg{display:inline-flex;border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.45));border-radius:999px;overflow:hidden;background:var(--color-surface-100,rgba(255,255,255,.85))}
.rx-i3d-seg button{cursor:pointer;border:0;background:transparent;color:var(--color-content-default,#333);padding:3px 11px;font:600 12px system-ui,sans-serif}
.rx-i3d-seg button[aria-pressed=true]{background:var(--color-selection-start,#335fff);color:#fff}
.rx-i3d-note{position:absolute;left:10px;right:10px;top:40px;z-index:2;font:12px system-ui,sans-serif;color:var(--color-content-default,#333);opacity:.8;pointer-events:none}
.rx-i3d-msg{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;text-align:center;padding:48px 16px 16px;font:13px system-ui,sans-serif;color:var(--color-content-default,#333);opacity:.85}
.rx-i3d-btn{cursor:pointer;border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.45));background:var(--color-surface-200,rgba(255,255,255,.6));color:inherit;border-radius:var(--rx-radius,8px);padding:4px 11px;font:600 12px system-ui,sans-serif}
`;

const id = Number(/^\/catalog\/(\d+)/.exec(location.pathname)?.[1]);
type Mode = "mannequin" | "me";
type CatItem = { id: number; name?: string; itemType?: string; assetType?: number };

async function main() {
  if (!id) return;
  const s = await loadSettings();
  if (!s["item3d.enabled"]) return;
  const host = await waitFor<HTMLElement>(".item-details-thumbnail-container", 15000);
  if (!host) return;
  injectStyle("rx-i3d-css", CSS);

  let mode: Mode = s["item3d.on"] === "me" ? "me" : "mannequin";
  let seq = 0, handle: ViewerHandle | null = null, assetType: number | null = null;

  const stage = h("div", { class: "rx-i3d-stage" });
  const note = h("div", { class: "rx-i3d-note", role: "status" });
  const segBtn = (m: Mode, label: string) => h("button", { type: "button", "aria-pressed": String(mode === m), onclick: () => { if (mode !== m) { mode = m; paintSeg(); void show(); } } }, label);
  const bMan = segBtn("mannequin", "Mannequin"), bMe = segBtn("me", "My avatar");
  const paintSeg = () => { bMan.setAttribute("aria-pressed", String(mode === "mannequin")); bMe.setAttribute("aria-pressed", String(mode === "me")); };
  const back = h("button", { class: "rx-i3d-btn", type: "button", onclick: () => closeOv() }, "Back to picture");
  const ov = h("div", { class: "rx-i3d-ov", hidden: true }, stage, note,
    h("div", { class: "rx-i3d-top" }, back, h("span", { class: "rx-i3d-seg", role: "group", "aria-label": "Show this item on" }, bMan, bMe)));
  const pill = h("button", { class: "rx-i3d-pill", type: "button", title: "See this item in 3D", onclick: () => openOv() }, "3D");
  host.append(pill, ov);

  const openOv = () => { ov.hidden = false; pill.hidden = true; void show(); };
  const closeOv = () => { seq++; handle?.destroy(); handle = null; stage.replaceChildren(); note.textContent = ""; ov.hidden = true; pill.hidden = false; };
  const message = (text: string, retry?: () => void) => {
    handle?.destroy(); handle = null;
    stage.replaceChildren(h("div", { class: "rx-i3d-msg" }, text, retry ? h("button", { class: "rx-i3d-btn", type: "button", onclick: retry }, "Try again") : null));
  };

  async function typeOfItem(): Promise<number | null> {
    if (assetType != null) return assetType;
    const fromPage = Number(document.querySelector<HTMLElement>("#asset-resale-data-container[data-is-bundle=false]")?.dataset.assetType);
    if (fromPage > 0) return (assetType = fromPage);
    const r = await rbx<{ data: CatItem[] }>("https://catalog.roblox.com/v1/catalog/items/details", {
      method: "POST", body: { items: [{ itemType: "Asset", id }] }, ttl: 600_000 });
    const it = r.data?.find((d) => d.id === id);
    return it?.itemType === "Asset" && it.assetType ? (assetType = it.assetType) : null;
  }
  async function myAvatar(): Promise<V2Avatar> {
    const me = await viewerId(); // shared/session.ts: meta tag, else one users/authenticated per tab
    if (!me) throw new ApiError(401, "not logged in");
    return rbx<V2Avatar>(`https://avatar.roblox.com/v2/avatar/users/${me}/avatar`, { ttl: 300_000, retry429: false });
  }

  async function show() {
    const my = ++seq;
    handle?.destroy(); handle = null; note.textContent = "";
    stage.replaceChildren(h("div", { class: "rx-i3d-msg" }, "Preparing…"));
    try {
      const t = await typeOfItem();
      if (my !== seq) return;
      if (!previewable(t ?? undefined)) return message("3D preview is not available for this kind of item.");
      const base = mode === "me" ? await myAvatar() : null;
      if (my !== seq) return;
      const av = buildItemAvatar(base, { id, assetTypeId: t! });
      if (!av) return message("3D preview is not available for this kind of item.");
      if (base?.assets?.some((a) => a.id === id)) note.textContent = "You are already wearing this item.";
      else if (mode === "me" && base) note.textContent = "Shown on your avatar; it replaces anything of the same kind you are wearing.";
      const hdl = await mountLazy(stage, renderBody(av));
      if (my !== seq) { hdl.destroy(); return; }
      handle = hdl;
    } catch (e) {
      if (my !== seq) return;
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 401 || status === 403) return message(plainNote("login"));
      if (status === 429) return message(plainNote("rate", (e as ApiError).retryAfter), () => void show());
      const err = e instanceof Avatar3dError ? e : new Avatar3dError("error");
      message(plainNote(err.kind, err.retryAfter), err.kind === "error" ? () => void show() : undefined);
    }
  }
}
main();
