import { rbx } from "../shared/api";
import { ASSET_NAME, buildItemAvatar, previewable, renderBody } from "../shared/avatar3d";
import { cardItem } from "../shared/itemextras";
import { getOutfitFull } from "../shared/outfitApi";
import { loadViewer } from "../shared/view3dLoader";

const read = { ttl: 300_000, retry429: false, mirror: false };
const catalog = "https://catalog.roblox.com/v1";
let cooldown = 0;

async function bundle(id: number, signal: AbortSignal) {
  const data = await rbx<{ items: { id: number; type: string }[] }>(`${catalog}/bundles/${id}/details`, read);
  const outfit = data.items.find(i => i.type === "UserOutfit");
  if (!outfit || !Number.isSafeInteger(outfit.id) || outfit.id <= 0 || signal.aborted) return;
  const { assets, playerAvatarType, scale, bodyColor3s } = await getOutfitFull(outfit.id);
  if (!assets.some(a => previewable(a.assetType?.id)) || (playerAvatarType !== "R15" && playerAvatarType !== "R6")) return;
  return renderBody({ assets, playerAvatarType, scales: scale, bodyColor3s });
}

async function model(id: number, type: number) {
  if (!previewable(type)) return;
  // A flat shirt or pants texture needs a body. Accessories and gear get the whole tile.
  if ([2, 11, 12, 18].includes(type)) {
    const avatar = buildItemAvatar(null, { id, assetTypeId: type });
    return avatar && renderBody(avatar);
  }
  const thumb = await rbx<{ state: string; imageUrl?: string }>(
    `https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${id}`, { ...read, ttl: 30_000 });
  return thumb.state === "Completed" ? thumb.imageUrl : undefined;
}

async function play(host: HTMLElement, ref: NonNullable<ReturnType<typeof cardItem>>, hint: string, signal: AbortSignal) {
  const { id, type } = ref;
  let source;
  if (type === "Bundle") source = await bundle(id, signal);
  else {
    let kind = hint === "EmoteAnimation" ? 61 : Number(hint) || Number(Object.keys(ASSET_NAME).find(k => ASSET_NAME[+k] === hint));
    if (!kind) {
      const details = await rbx<{ assetType: number }>(`${catalog}/catalog/items/${id}/details?itemType=Asset`, read);
      kind = details.assetType;
    }
    if (signal.aborted) return false;
    if (kind === 61) {
      const emote = await import(chrome.runtime.getURL("content/emote-preview.js")) as typeof import("./emotePreview");
      return !signal.aborted && emote.playEmote(host, id, signal);
    }
    source = await model(id, kind);
  }
  if (!source || signal.aborted) return false;
  const viewer = await loadViewer();
  if (signal.aborted) return false;
  const handle = viewer.mountViewer(host, source, { preview: true, rateLimitUi: false });
  signal.addEventListener("abort", handle.destroy, { once: true });
  await handle.ready;
  return true;
}

// Observe only the active card. Roblox can swap its still for a native player after dwell.
export async function preview(card: HTMLElement, link: HTMLAnchorElement, ac: AbortController) {
  const { signal } = ac;
  const href = link.href;
  const ref = cardItem(href);
  const img = card.querySelector<HTMLImageElement>(".item-card-thumb-container .thumbnail-2d-container img, .rx-pi-pic img, img.rx-th");
  const native = ".catalog-item-card-animated-thumbnail-visible, .catalog-item-card-thumbnail-2d-hidden, .thumbnail-animation-container canvas, video";
  const type = card.dataset.assetType;
  const valid = () => card.isConnected && link.href === href && card.dataset.assetType === type
    && card.contains(link) && card.contains(img) && !card.querySelector(native);
  if (signal.aborted || Date.now() < cooldown || !ref || link.origin !== location.origin || !img || !valid() || !img.offsetWidth) return ac.abort();
  const hint = type || (card.closest(".current-items") && /^#!\/emote-animations\b/.test(location.hash) ? "61" : "");
  const host = document.createElement("div");
  host.className = "rx-card-preview";
  host.inert = true;
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:absolute;pointer-events:none;overflow:hidden;background:transparent;border-radius:inherit;opacity:0";
  img.after(host);
  const fit = () => Object.assign(host.style, {
    top: img.offsetTop + "px", left: img.offsetLeft + "px", width: img.offsetWidth + "px", height: img.offsetHeight + "px",
  });
  fit();
  const stop = () => ac.abort();
  const visible = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) stop(); });
  const resize = new ResizeObserver(fit);
  const changes = new MutationObserver(records => {
    if (!valid() || !host.isConnected || records.some(r => r.target === img && r.attributeName === "src")) stop();
  });
  const timeout = setTimeout(stop, 12_000);
  let opacity: string | undefined;
  signal.addEventListener("abort", () => {
    clearTimeout(timeout);
    changes.disconnect(); resize.disconnect(); visible.disconnect();
    host.remove();
    if (opacity !== undefined && img.style.opacity === "0") img.style.opacity = opacity;
  }, { once: true });
  visible.observe(img);
  resize.observe(img);
  changes.observe(card, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "src", "class", "data-asset-type"] });
  host.addEventListener("webglcontextlost", stop, { capture: true, signal });
  try {
    if (!await play(host, ref, hint, signal) || signal.aborted || !valid()) return stop();
    clearTimeout(timeout);
    opacity = img.style.opacity;
    img.style.opacity = "0";
    host.style.opacity = "1";
  } catch (error) {
    const e = error as { status?: number; kind?: string; retryAfter?: number };
    if (e?.status === 429 || e?.kind === "rate") cooldown = Date.now() + (e.retryAfter || 30) * 1000;
    if (e?.status === 401 || e?.kind === "login") cooldown = Date.now() + 30_000;
    stop();
  }
}
