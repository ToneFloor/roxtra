// 3D view + "try on my avatar" on item and bundle pages. NOT a content script: an ES module (content/item3d-ui.js) that the small hook in
// content/item3d.ts imports once the item picture is on screen.
//  - Opens in 3D by itself (setting item3d.on = me / item; "click" = only on the 3D button) when you are logged in and the item can be worn: the 2D picture stays
//    until the first 3D frame is drawn, then the 3D view fades in over it (absolutely placed in Roblox's thumbnail box: no layout shift).
//  - "On my avatar" (default, item3d.on): your current avatar (v2 avatar API) with this item added; single-slot items replace the worn
//    one, heads replace heads, stackable accessories are added (shared/avatar3d.ts buildItemAvatar). Bundles put on every part.
//  - "Item only": accessories / body parts as Roblox's own 3D item model (assets-thumbnail-3d), clothing on a plain mannequin, bundles as
//    their own outfit. Emotes play on a stand-in body (Roblox's animated thumbnail); "on my avatar" is not possible for them.
//  - READ ONLY: everything is a render request (POST avatar/v1/avatar/render, shared/avatarRender.ts) or a public read; the real avatar
//    never changes. Renders are cached per definition for the tab (view3d.ts), so switching back and forth costs nothing.
//  - Roblox's own 3D button (logged in) opens this view instead of Roblox's item-only one; "2D" closes it. Without that button a small
//    "3D" pill sits on the picture.
import { ApiError, rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { h, injectStyle } from "../shared/dom";
import type { Settings } from "../shared/settingsCore";
import { buildItemAvatar, plainNote, previewable, renderBody, type V2Avatar } from "../shared/avatar3d";
import { getOutfitFull } from "../shared/outfitApi";
import { loadViewer, asAvatar3dError, type ViewerHandle, type ViewerSource } from "../shared/view3dLoader";

const CSS = `
.rx-i3d-pill,.rx-i3d-top button,.rx-i3d-chip{box-sizing:border-box;height:28px;border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);border-radius:var(--rx-pill);font:600 12px/1 var(--rx-font);box-shadow:var(--rx-shadow-1)}
.rx-i3d-pill{position:absolute;left:8px;top:8px;z-index:7;cursor:pointer;padding:0 12px}
.rx-i3d-pill:hover,.rx-i3d-top button:hover:not([aria-pressed=true]):not(:disabled){background:var(--rx-hover)}
.rx-i3d-chip{position:absolute;left:8px;top:8px;z-index:7;display:inline-flex;align-items:center;gap:6px;padding:0 10px;color:var(--rx-text-muted);pointer-events:none;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease)}
.rx-i3d-chip::before,.rx-i3d-busy::before{content:"";width:10px;height:10px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:rx-spin .8s linear infinite}
.rx-i3d-ov{position:absolute;inset:0;z-index:6;overflow:hidden;background:var(--rx-surface-1);border-radius:inherit;opacity:1;transition:opacity var(--rx-dur-3) var(--rx-ease)}
.rx-i3d-ov[hidden]{display:block;visibility:hidden;opacity:0;pointer-events:none;transition:opacity var(--rx-dur-2) var(--rx-ease-out),visibility 0s linear var(--rx-dur-2)}
.rx-i3d-ov.rx-i3d-wait{opacity:0;pointer-events:none}
.rx-i3d-stages,.rx-i3d-stages>.rx-i3d-stage{position:absolute;inset:0}
.rx-i3d-stage{transition:opacity var(--rx-dur-2) var(--rx-ease)}
.rx-i3d-stage.rx-i3d-next{opacity:0;pointer-events:none}
.rx-i3d-top{position:absolute;left:8px;right:8px;top:8px;z-index:2;display:flex;gap:6px;align-items:center;pointer-events:none}
.rx-i3d-top>*{pointer-events:auto}
.rx-i3d-top .rx-i3d-sp{flex:1;pointer-events:none}
.rx-i3d-top button{cursor:pointer;padding:0 12px}
.rx-i3d-seg{display:inline-flex;padding:2px;gap:2px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill);background:var(--rx-surface-0);box-shadow:var(--rx-shadow-1)}
.rx-i3d-seg button{height:22px;border:0;box-shadow:none;background:transparent;color:var(--rx-text);padding:0 10px}
.rx-i3d-seg button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary)}
.rx-i3d-seg[hidden]{display:none}
.rx-i3d-busy{display:inline-flex;width:14px;color:var(--rx-text-muted)}.rx-i3d-busy[hidden]{display:none}
.rx-i3d-note{position:absolute;left:8px;right:8px;top:42px;z-index:2;font:12px/1.3 var(--rx-font);color:var(--rx-text-muted);pointer-events:none;text-align:right}
.rx-i3d-msg{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;text-align:center;padding:48px 16px 16px;font:13px var(--rx-font);color:var(--rx-text)}
.rx-i3d-msg button{cursor:pointer;height:28px;padding:0 12px;border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:inherit;border-radius:var(--rx-pill);font:600 12px var(--rx-font)}
.rx-i3d-emote{position:absolute;inset:44px 24px 24px}
`;

type Mode = "me" | "item";
type Target = { id: number; bundle: boolean };
type Kind = { type: "asset"; assetType: number } | { type: "emote" } | { type: "bundle" } | { type: "none" };
const NATIVE = "button.enable-three-dee";
const CLASSIC = new Set([2, 11, 12, 18]); // flat textures (t-shirt, shirt, pants, face): need a body even "item only"
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const read = { ttl: 300_000, retry429: false } as const;

/** What kind of thing this page sells, as far as a 3D preview goes. */
async function kindOf(t: Target): Promise<Kind> {
  if (t.bundle) return { type: "bundle" };
  let at = Number(document.querySelector<HTMLElement>("#asset-resale-data-container[data-is-bundle=false]")?.dataset.assetType);
  if (!(at > 0)) {
    const r = await rbx<{ data?: { id: number; itemType?: string; assetType?: number }[] }>("https://catalog.roblox.com/v1/catalog/items/details", {
      method: "POST", body: { items: [{ itemType: "Asset", id: t.id }] }, ttl: 600_000 });
    const it = r.data?.find((d) => d.id === t.id);
    at = it?.itemType === "Asset" && it.assetType ? it.assetType : 0;
  }
  if (at === 61) return { type: "emote" };
  return previewable(at) ? { type: "asset", assetType: at } : { type: "none" };
}

async function myAvatar(): Promise<V2Avatar> {
  const me = await viewerId();
  if (!me) throw new ApiError(401, "not logged in");
  return rbx<V2Avatar>(`https://avatar.roblox.com/v2/avatar/users/${me}/avatar`, read);
}

/** Roblox's own 3D model of a single item (thumbnail-3d JSON URL), polled while Pending; null when Roblox has none. */
async function itemModel(id: number): Promise<string | null> {
  for (let i = 0; i < 6; i++) {
    const r = await rbx<{ state?: string; imageUrl?: string }>(`https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${id}`, { ttl: i ? 0 : 60_000, retry429: false }).catch(() => null);
    if (r?.state === "Completed" && r.imageUrl) return r.imageUrl;
    if (r?.state !== "Pending") return null;
    await sleep(1500);
  }
  return null;
}

/** The bundle's own outfit, as an avatar (its body colours, scales and every part). */
async function bundleAvatar(id: number): Promise<V2Avatar | null> {
  const d = await rbx<{ items?: { id: number; type: string }[] }>(`https://catalog.roblox.com/v1/bundles/${id}/details`, read);
  const outfit = d.items?.find((i) => i.type === "UserOutfit");
  if (!outfit) return null;
  const o = await getOutfitFull(outfit.id);
  if (o.playerAvatarType !== "R15" && o.playerAvatarType !== "R6") return null;
  return { assets: o.assets, playerAvatarType: o.playerAvatarType, scales: o.scale, bodyColor3s: o.bodyColor3s } as V2Avatar;
}

/** The viewer source for this item in this mode, or a reason it cannot be shown. */
async function sourceFor(t: Target, k: Kind, mode: Mode): Promise<{ src: ViewerSource; note: string } | { why: string }> {
  const none = { why: "3D preview is not available for this kind of item." };
  if (k.type === "none" || k.type === "emote") return none;
  if (k.type === "bundle") {
    const b = await bundleAvatar(t.id);
    if (!b?.assets?.some((a) => previewable(a.assetType?.id))) return none;
    if (mode === "item") return { src: renderBody(b), note: "" };
    let av: V2Avatar | null = await myAvatar();
    for (const a of b.assets ?? []) if (av && a.assetType && previewable(a.assetType.id)) av = buildItemAvatar(av, { id: a.id, assetTypeId: a.assetType.id });
    return av ? { src: renderBody(av), note: "Bundle on your avatar (your body colours stay)." } : none;
  }
  if (mode === "me") {
    const base = await myAvatar();
    const av = buildItemAvatar(base, { id: t.id, assetTypeId: k.assetType });
    if (!av) return none;
    return { src: renderBody(av), note: base.assets?.some((a) => a.id === t.id) ? "You are already wearing this item." : "" };
  }
  if (!CLASSIC.has(k.assetType)) { const url = await itemModel(t.id); if (url) return { src: url, note: "" }; }
  const av = buildItemAvatar(null, { id: t.id, assetTypeId: k.assetType }); // clothing (or an item Roblox has no 3D model for) on a mannequin
  return av ? { src: renderBody(av), note: "" } : none;
}

export function mount(host: HTMLElement, t: Target, s: Settings): void {
  if (host.querySelector(".rx-i3d-ov")) return;
  injectStyle("rx-i3d-css", CSS);
  let mode: Mode = s["item3d.on"] === "item" || s["item3d.on"] === "mannequin" ? "item" : "me";
  let seq = 0, handle: ViewerHandle | null = null, emoteStop: AbortController | null = null, kind: Promise<Kind> | null = null;
  let open = false;

  const stages = h("div", { class: "rx-i3d-stages" });
  const note = h("div", { class: "rx-i3d-note", role: "status" });
  const busy = h("span", { class: "rx-i3d-busy", hidden: true, "aria-label": "Loading" });
  const segBtn = (m: Mode, label: string, title: string) => h("button", { type: "button", title, "aria-pressed": String(mode === m), onclick: () => { if (mode !== m) { mode = m; paintSeg(); void show(); } } }, label);
  const bMe = segBtn("me", "On my avatar", "Your current avatar wearing this item (a preview: nothing is changed)");
  const bItem = segBtn("item", "Item only", "The item by itself");
  const seg = h("span", { class: "rx-i3d-seg", role: "group", "aria-label": "Show this item" }, bMe, bItem);
  const paintSeg = () => { bMe.setAttribute("aria-pressed", String(mode === "me")); bItem.setAttribute("aria-pressed", String(mode === "item")); };
  const back = h("button", { type: "button", title: "Back to the picture", "aria-label": "Back to the 2D picture", onclick: () => closeOv() }, "2D");
  // UGC Tester (content/ugctester-ui.js): this item plus anything else you paste, on your avatar or a mannequin; imported on the click
  const tester = s["avatar.ugcTester"] === false ? null : h("button", { type: "button", "data-rx": "ugc-open", title: "Open the UGC Tester with this item: mix it with other items, switch R6 / R15 and body colour (a preview only)",
    onclick: () => void (import(/* @vite-ignore */ chrome.runtime.getURL("content/ugctester-ui.js")) as Promise<typeof import("./ugcTester")>)
      .then((u) => u.openTester([{ id: t.id, kind: t.bundle ? "bundle" : "asset" }])).catch(() => {}) }, "Test on avatar");
  const ov = h("div", { class: "rx-i3d-ov", hidden: true, "data-rx": "item3d" }, stages,
    h("div", { class: "rx-i3d-top" }, back, busy, h("span", { class: "rx-i3d-sp" }), tester, seg), note);
  const pill = h("button", { class: "rx-i3d-pill", type: "button", title: "See this item in 3D, on your avatar", onclick: () => openOv(false) }, "3D");
  let chip: HTMLElement | null = null;
  host.append(pill, ov);

  // Roblox's own 3D button (logged in) opens this view; ours hides while Roblox's is there (scoped observer on the picture box only).
  const native = () => host.querySelector<HTMLElement>(NATIVE);
  const paintPill = () => { pill.hidden = open || !!native(); };
  new MutationObserver(paintPill).observe(host, { childList: true, subtree: true });
  host.addEventListener("click", (e) => {
    const b = (e.target as Element | null)?.closest?.(NATIVE);
    if (!b || open || !host.contains(b)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    openOv(false);
  }, { capture: true });
  paintPill();

  const kindNow = () => (kind ??= kindOf(t).catch(() => ({ type: "none" }) as Kind));

  function openOv(auto: boolean) {
    open = true; paintPill();
    ov.hidden = false;
    if (auto) { ov.classList.add("rx-i3d-wait"); chip = h("span", { class: "rx-i3d-chip", role: "status" }, "Loading 3D…"); host.append(chip); }
    else back.focus({ preventScroll: true });
    void show(auto);
  }
  // The overlay fades out (CSS); the viewer is torn down after it so the fade shows the model, not an empty card.
  function closeOv() {
    const my = ++seq, old = handle, oldEmote = emoteStop; handle = null; emoteStop = null;
    open = false; ov.hidden = true; ov.classList.remove("rx-i3d-wait"); chip?.remove(); chip = null; paintPill();
    (native() ?? pill).focus({ preventScroll: true });
    setTimeout(() => { old?.destroy(); oldEmote?.abort(); if (my === seq) { stages.replaceChildren(); note.textContent = ""; } }, 260);
  }
  const live = () => { ov.classList.remove("rx-i3d-wait"); chip?.remove(); chip = null; };
  const settleStage = (stage: HTMLElement) => { for (const el of [...stages.children]) if (el !== stage) el.remove(); stage.classList.remove("rx-i3d-next"); };
  const message = (stage: HTMLElement, text: string, retry?: () => void) => {
    stage.replaceChildren(h("div", { class: "rx-i3d-msg" }, text, retry ? h("button", { type: "button", onclick: retry }, "Try again") : null));
    settleStage(stage);
  };

  async function show(auto = false) {
    const my = ++seq;
    // the new view builds in a second, invisible stage; the old one stays until the new one has drawn (no blank flash when switching)
    const stage = h("div", { class: "rx-i3d-stage rx-i3d-next" });
    stages.append(stage);
    const prev = handle, prevEmote = emoteStop; handle = null; emoteStop = null;
    busy.hidden = false;
    const done = () => { if (my === seq) { busy.hidden = true; prev?.destroy(); prevEmote?.abort(); } };
    const fail = (text: string, retry?: () => void) => {
      if (my !== seq) return;
      done();
      if (auto) return closeOv(); // opened by itself: quietly stay on the 2D picture
      live(); message(stage, text, retry);
    };
    try {
      const k = await kindNow();
      if (my !== seq) return;
      seg.hidden = k.type === "emote";
      if (k.type === "emote") {
        const ac = new AbortController(); emoteStop = ac;
        const box = h("div", { class: "rx-i3d-emote" }); stage.append(box);
        const emote = await import(chrome.runtime.getURL("content/emote-preview.js")) as typeof import("./emotePreview");
        const ok = my === seq && await emote.playEmote(box, t.id, ac.signal);
        if (my !== seq) return;
        if (!ok) return fail("This emote has no preview.");
        note.textContent = "Emotes play on a stand-in body.";
        done(); settleStage(stage); live();
        return;
      }
      const r = await sourceFor(t, k, mode);
      if (my !== seq) return;
      if ("why" in r) return fail(r.why);
      note.textContent = r.note;
      const viewer = await loadViewer();
      if (my !== seq) return;
      const first = !prev && !prevEmote;
      // a 429 countdown needs a visible stage: only the first view of an opened overlay shows it, a switch reports it as a message
      const hd = viewer.mountViewer(stage, r.src, { rateLimitUi: !auto && first });
      handle = hd;
      if (first) settleStage(stage); // nothing to keep on screen: show the viewer's own progress text now
      await hd.ready;
      if (my !== seq) return;
      done(); settleStage(stage); live();
    } catch (e) {
      if (my !== seq) return;
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 401 || status === 403) return fail(plainNote("login"));
      if (status === 429) return fail(plainNote("rate", (e as ApiError).retryAfter), () => void show());
      const err = asAvatar3dError(e);
      fail(plainNote(err.kind, err.retryAfter), err.kind === "error" ? () => void show() : undefined);
    }
  }

  // Open by itself: only logged in (Roblox builds 3D only for a signed-in viewer) and only for things that can be shown.
  if (s["item3d.on"] !== "click") void (async () => {
    if (!(await viewerId().catch(() => null))) return;
    const k = await kindNow();
    if (k.type !== "none" && !open) openOv(true);
  })();
}
