// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (thumbnail customization: per-thumbnail enable, pose, field of view, horizontal rotation, headshot distance, sliders `ht`, read `fat`/`sBe`, write `lBe`/`uBe` ~34030-34560). The UI is Roxtra's own.
// "Thumbnail" tab of the Avatar Studio: the profile thumbnail camera creator and pose picker. Lives inside the studio module
// (content/avatar-studio.js), so nothing here loads before the studio is opened, and nothing is read before this tab is opened.
// Reads: GET /v4/avatar?selectionTypes=4 (your thumbnail settings), the two current thumbnails, your emotes on a click.
// The ONE write (PATCH /v4/avatar, UpdateThumbnailCustomizations) exists only with the avatar.thumbnailCamera setting on, and only after
// an explicit Apply / Reset click and a confirm dialog (shared/confirm.ts) that lists every change. Default: preview only.
import { h } from "../shared/dom";
import { rbx } from "../shared/api";
import { requireViewerId } from "../shared/session";
import { confirmDialog } from "../shared/confirm";
import { errMsg, runSteps } from "../shared/avatarwear";
import { renderBody, definitionKey, plainNote } from "../shared/avatar3d";
import { loadViewer, asAvatar3dError, type ViewerHandle } from "../shared/view3dLoader";
import { EMOTE_ASSET_TYPE, inventoryUrl, lookToV2, type Emote, type EmoteSlots, type Look } from "../shared/avatareditor";
import {
  CAM_RANGE, THUMB_KINDS, THUMB_LABEL, THUMB_READ_URL, changedKinds, defaultState, describeThumbChange, normalizeCam, parseThumbState, previewCamera, resetStep, thumbStep,
  type Range, type ThumbCam, type ThumbKind, type ThumbState,
} from "../shared/thumbcam";

export const THUMB_CSS = `
#rx-av .rx-th-grid{display:grid;grid-template-columns:repeat(2,minmax(0,280px));gap:12px;margin:8px 0}
#rx-av .rx-th-card{display:flex;flex-direction:column;gap:6px;min-width:0}
#rx-av .rx-th-card>b{font-size:12px;color:var(--rx-text-muted);font-weight:600}
#rx-av .rx-th-box{position:relative;aspect-ratio:1;border-radius:var(--rx-r2);overflow:hidden;background:var(--rx-surface-2);border:1px solid var(--rx-line)}
#rx-av .rx-th-box img{display:block;width:100%;height:100%;object-fit:contain}
#rx-av .rx-th-box .rx-stage-note{bottom:8px}
#rx-av .rx-th-pose{display:flex;gap:8px;align-items:center}
#rx-av .rx-th-pose img,#rx-av .rx-th-pose .rx-ph{width:40px;height:40px;border-radius:var(--rx-r1);flex:none;background:var(--rx-surface-3)}
#rx-av .rx-th-changes{margin:6px 0;padding:8px 10px;border-radius:var(--rx-r2);background:var(--rx-surface-2);font-size:12px;line-height:1.5}
#rx-av .rx-th-changes ul{margin:2px 0 0;padding-left:16px}
#rx-av .rx-form .rx-off{opacity:.5}
#rx-av .rx-th-form{grid-template-columns:170px minmax(0,420px)}
@media(max-width:560px){#rx-av .rx-th-grid,#rx-av .rx-th-form{grid-template-columns:minmax(0,1fr)}}
`;

export type ThumbCtx = {
  look: () => Look | null;
  emotes: () => EmoteSlots | null;
  canApply: boolean;
  studio3d: boolean;
};

const USER_THUMB: Record<ThumbKind, string> = { fullBody: "users/avatar", headshot: "users/avatar-headshot" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The thumbnail Roblox serves now (never from a cache: after Apply it is redrawn; Pending is asked again a few times). */
async function currentThumb(kind: ThumbKind, uid: number): Promise<string | null> {
  for (let i = 0; i < 5; i++) {
    const r = await rbx<{ data?: { state?: string; imageUrl?: string | null }[] }>(`https://thumbnails.roblox.com/v1/${USER_THUMB[kind]}?userIds=${uid}&size=420x420&format=Png&isCircular=false`, { ttl: 0, fresh: true, retry429: false }).catch(() => null);
    const d = r?.data?.[0];
    if (d?.state === "Completed" && d.imageUrl) return d.imageUrl;
    if (d?.state !== "Pending") return null;
    await sleep(1500);
  }
  return null;
}

export function thumbPane(ctx: ThumbCtx): { el: HTMLElement; render: () => void; destroy: () => void } {
  const el = h("div", { "data-pane": "thumb" });
  let saved: ThumbState | null = null, draft: ThumbState = defaultState(), kind: ThumbKind = "fullBody";
  let readErr = "", started = false, busy = false, result: { ok: boolean; text: string }[] = [], uid = 0;
  const now: Record<ThumbKind, string | null | undefined> = { fullBody: undefined, headshot: undefined };
  const owned: Emote[] = [];
  let emoteToken: string | null | undefined, emotesBusy = false;
  const poseName = (id: number) => ctx.emotes()?.find((e) => e?.assetId === id)?.name ?? owned.find((e) => e.assetId === id)?.name ?? `emote #${id}`;

  // ── 3D preview with the thumbnail camera (no render request beyond the studio's: same definition, cached by the viewer) ──
  const stage = h("div", { class: "rx-th-box", "data-rx": "thumb-preview" });
  const note = h("div", { class: "rx-stage-note", "data-rx": "thumb-preview-note" });
  let handle: ViewerHandle | null = null, shownKey = "", seq = 0;
  const camNow = () => previewCamera(kind, draft[kind]);
  const paint3d = async () => {
    if (!ctx.studio3d) { stage.replaceChildren(h("div", { class: "rx-stage-note" }, "Turn on the live 3D preview in Roxtra settings to see the camera here.")); return; }
    const look = ctx.look();
    if (!look) return;
    let key: string, body;
    try { body = renderBody(lookToV2(look)); key = definitionKey(body); } catch { return; }
    if (handle && key === shownKey) { handle.setCamera(camNow()); return; }
    const my = ++seq;
    try {
      const viewer = await loadViewer();
      if (my !== seq) return;
      handle?.destroy();
      handle = viewer.mountViewer(stage, body, { preview: true, autoRotate: false, camera: camNow() });
      shownKey = key;
      await handle.ready;
    } catch (e) {
      if (my !== seq) return;
      handle = null; shownKey = "";
      const err = asAvatar3dError(e);
      stage.replaceChildren(note); note.textContent = plainNote(err.kind, err.retryAfter);
    }
  };

  const loadNow = (k: ThumbKind) => {
    if (!uid) return;
    now[k] = undefined;
    void currentThumb(k, uid).then((u) => { now[k] = u; render(); });
  };
  const read = async () => {
    started = true; render();
    try {
      uid = uid || await requireViewerId();
      const st = parseThumbState(await rbx<unknown>(THUMB_READ_URL, { ttl: 0, fresh: true, retry429: false }));
      if (!st) throw new Error("Roblox answered in an unexpected shape");
      saved = st; draft = structuredClone(st); readErr = "";
    } catch (e) { readErr = `Could not read your thumbnail settings: ${errMsg(e)}. Are you logged in?`; }
    for (const k of THUMB_KINDS) if (uid) loadNow(k);
    render();
  };
  const loadEmotes = async () => {
    if (emotesBusy) return;
    emotesBusy = true; render();
    try {
      const r = await rbx<{ avatarInventoryItems?: { itemId?: number; itemName?: string }[]; nextPageToken?: string }>(inventoryUrl(EMOTE_ASSET_TYPE, emoteToken ?? null), { private: true, ttl: 60_000, retry429: false });
      for (const x of r.avatarInventoryItems ?? []) { const id = x.itemId; if (Number.isSafeInteger(id) && (id as number) > 0 && !owned.some((o) => o.assetId === id)) owned.push({ assetId: id as number, name: x.itemName || `#${id}` }); }
      emoteToken = r.nextPageToken || null;
    } catch (e) { result = [{ ok: false, text: `Could not load your emotes: ${errMsg(e)}` }]; }
    emotesBusy = false; render();
  };

  const set = (patch: Partial<ThumbCam>) => { draft[kind] = normalizeCam({ ...draft[kind], ...patch }); render(); };
  const slider = (key: "fieldOfView" | "yaw" | "distanceScale", label: string, unit: string, r: Range, off: boolean) => {
    const v = String(draft[kind][key]);
    const num = h("input", { type: "text", value: v, inputmode: "decimal", "aria-label": `${label} value`, "data-rx": `thumb-${key}-value`, ...(off ? { disabled: true } : {}) }) as HTMLInputElement;
    const rng = h("input", { type: "range", min: String(r.min), max: String(r.max), step: String(r.step), value: v, "aria-label": label, "data-rx": `thumb-${key}`, ...(off ? { disabled: true } : {}) }) as HTMLInputElement;
    // the slider moves the 3D camera at once (one redraw, no request); the panel re-renders when it is released
    rng.oninput = () => { num.value = rng.value; draft[kind] = normalizeCam({ ...draft[kind], [key]: Number(rng.value) }); handle?.setCamera(camNow()); };
    rng.onchange = () => render();
    num.onchange = () => set({ [key]: num.value } as unknown as Partial<ThumbCam>);
    return [h("label", { class: off ? "rx-off" : "" }, `${label} (${r.min}${unit} to ${r.max}${unit})`), h("span", { class: "rx-slider" }, rng, num)];
  };

  const apply = async (kinds: ThumbKind[], reset: boolean) => {
    if (!saved || busy) return;
    const lines = reset ? kinds.map((k) => `${THUMB_LABEL[k]}: back to Roblox's default camera and pose`) : kinds.flatMap((k) => describeThumbChange(k, saved![k], draft[k], poseName));
    const step = reset ? resetStep(kinds) : thumbStep(Object.fromEntries(kinds.map((k) => [k, draft[k]])) as Partial<ThumbState>);
    const ok = await confirmDialog({
      title: reset ? "Reset your profile thumbnails?" : "Change your profile thumbnails?",
      body: [h("div", null, "This changes your Roblox account. Exactly this will happen:"), h("ul", null, lines.map((l) => h("li", null, l))),
        h("div", { style: { marginTop: "8px", fontSize: "12px", opacity: ".8" } }, `One request: PATCH /v4/avatar (UpdateThumbnailCustomizations). Roblox redraws the thumbnails afterwards, which can take a minute.`)],
      confirm: reset ? "Reset thumbnails" : "Apply to my thumbnails", danger: true,
    });
    if (!ok) return;
    busy = true; result = [{ ok: true, text: "Sending…" }]; render();
    const r = await runSteps([step], poseName);
    busy = false; result = r.report;
    if (r.ok) await read(); else render();
  };

  function render() {
    if (!started) { void read(); return; }
    const parts: Node[] = [h("div", { class: "rx-sum" }, "Choose how the camera frames your profile picture (headshot) and your full-body thumbnail, and which emote pose they show. The preview on the left follows your edits; nothing changes on Roblox until you press Apply and confirm.")];
    if (readErr) parts.push(h("div", { class: "rx-err", "data-rx": "thumb-error" }, readErr));
    const seg = h("div", { class: "rx-seg", role: "group", "aria-label": "Which thumbnail" }, THUMB_KINDS.map((k) =>
      h("button", { type: "button", "data-rx": `thumb-kind-${k}`, "aria-pressed": String(k === kind), onclick: () => { kind = k; render(); } }, THUMB_LABEL[k])));
    parts.push(h("div", { class: "rx-row" }, seg, saved ? h("span", { class: "rx-hint", "data-rx": "thumb-saved" }, saved[kind].custom ? "Custom on Roblox now" : "Roblox's default now") : null));

    const nowImg = now[kind];
    parts.push(h("div", { class: "rx-th-grid" },
      h("div", { class: "rx-th-card" }, h("b", null, "Preview (approximate)"), stage),
      h("div", { class: "rx-th-card" }, h("b", null, "On Roblox now"), h("div", { class: "rx-th-box", "data-rx": "thumb-now" },
        nowImg ? h("img", { src: nowImg, alt: `Your ${THUMB_LABEL[kind].toLowerCase()} thumbnail` }) : h("div", { class: "rx-stage-note" }, nowImg === null ? "Not available" : "Loading…")))));

    const d = draft[kind], off = !d.custom;
    const form = h("div", { class: "rx-form rx-th-form" });
    const custom = h("input", { type: "checkbox", "data-rx": "thumb-custom", ...(d.custom ? { checked: true } : {}) }) as HTMLInputElement;
    custom.onchange = () => set({ custom: custom.checked });
    form.append(h("label", null, "Custom camera and pose"), h("label", { class: "rx-row" }, custom, h("span", { class: "rx-hint" }, off ? "Off: Roblox's default framing" : "On")));
    form.append(...slider("fieldOfView", "Field of view", "°", CAM_RANGE.fieldOfView, off), ...slider("yaw", "Rotation", "°", CAM_RANGE.yaw, off));
    if (kind === "headshot") form.append(...slider("distanceScale", "Distance", "x", CAM_RANGE.distanceScale, off));
    else form.append(h("label", { class: "rx-off" }, "Distance"), h("span", { class: "rx-hint" }, "Full body always frames the whole avatar (Roblox fixes the distance)."));

    // pose: Roblox's default, or any emote you own (the equipped ones are offered without a request)
    const poses = new Map<number, string>();
    for (const e of ctx.emotes() ?? []) if (e) poses.set(e.assetId, e.name);
    for (const e of owned) poses.set(e.assetId, e.name);
    if (d.poseAssetId && !poses.has(d.poseAssetId)) poses.set(d.poseAssetId, poseName(d.poseAssetId));
    const sel = h("select", { "data-rx": "thumb-pose", "aria-label": "Pose", ...(off ? { disabled: true } : {}) },
      h("option", { value: "" }, "Default pose"), [...poses].map(([id, name]) => h("option", { value: String(id), ...(id === d.poseAssetId ? { selected: true } : {}) }, name))) as HTMLSelectElement;
    sel.onchange = () => set({ poseAssetId: sel.value ? Number(sel.value) : null });
    const more = emoteToken !== null ? h("button", { class: "rx-btn rx-sec", type: "button", "data-rx": "thumb-load-emotes", ...(emotesBusy || off ? { disabled: true } : {}), onclick: loadEmotes }, emotesBusy ? "Loading…" : owned.length ? "Load more emotes" : "Load my emotes") : null;
    form.append(h("label", { class: off ? "rx-off" : "" }, "Pose"), h("span", { class: "rx-th-pose" }, sel, more));
    parts.push(form);
    if (!off && d.poseAssetId) parts.push(h("div", { class: "rx-hint" }, "The pose shows on Roblox's thumbnail after Apply; the 3D preview shows the camera only."));

    // what would change (both thumbnails), and the buttons
    const changed = saved ? changedKinds(saved, draft) : [];
    const customNow = saved ? THUMB_KINDS.filter((k) => saved![k].custom) : [];
    parts.push(h("div", { class: "rx-th-changes", "data-rx": "thumb-changes" }, changed.length
      ? [h("b", null, "Draft changes"), h("ul", null, changed.flatMap((k) => describeThumbChange(k, saved![k], draft[k], poseName)).map((l) => h("li", null, l)))]
      : "No changes yet."));
    const btns: Node[] = [];
    if (ctx.canApply) {
      btns.push(h("button", { class: "rx-btn", type: "button", "data-rx": "thumb-apply", ...(changed.length && !busy ? {} : { disabled: true }), onclick: () => apply(changed, false) }, "Apply…"));
      btns.push(h("button", { class: "rx-btn rx-sec", type: "button", "data-rx": "thumb-reset", ...(customNow.length && !busy ? {} : { disabled: true }), onclick: () => apply(THUMB_KINDS, true) }, "Reset to default…"));
    }
    btns.push(h("button", { class: "rx-btn rx-sec", type: "button", "data-rx": "thumb-revert", ...(changed.length ? {} : { disabled: true }), onclick: () => { if (saved) draft = structuredClone(saved); render(); } }, "Undo draft"));
    parts.push(h("div", { class: "rx-row" }, btns));
    if (!ctx.canApply) parts.push(h("div", { class: "rx-hint", "data-rx": "thumb-preview-only" }, "Preview only. To apply a camera or pose to your real thumbnails, turn on \"Change profile thumbnail camera and pose\" in Roxtra settings → Avatar."));
    if (result.length) parts.push(h("div", { "data-rx": "thumb-result" }, result.map((x) => h("div", { class: x.ok ? "rx-ok" : "rx-err" }, x.text))));
    el.replaceChildren(...parts);
    // only once the saved camera is known (or could not be read): mounting earlier drew the first frame with the default
    // camera (fov 30, yaw 0) and the saved one replaced it a frame later, a visible jump and a stale data-fov for checks
    if (saved || readErr) void paint3d();
  }
  return { el, render, destroy: () => { seq++; handle?.destroy(); handle = null; shownKey = ""; } };
}
