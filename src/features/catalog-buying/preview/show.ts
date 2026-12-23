// The moving preview on one item card: 3D, an emote, or clothes on a mannequin. Roblox's still picture stays until our first frame is drawn
// and comes back the moment anything about the card changes.
import { isDrawing } from "../../../core/again";
import { cardItem, type ItemRef } from "../../items/public";
import { ASSET_NAME, buildItemAvatar, previewable, renderBody, type V2Avatar, type ViewerOpts, type ViewerSource } from "../../avatar/public";

export type PreviewIO = {
  /** A public read of Roblox's API. An answer that is not `ok` rejects, and is not kept. `signal`: the pointer left the card, nobody waits any more. */
  api(url: string, ok: (r: Rec) => boolean, signal: AbortSignal): Promise<Rec>;
  outfit(id: number, signal: AbortSignal): Promise<V2Avatar>;
  emote(box: HTMLElement, id: number, signal: AbortSignal): Promise<boolean>;
  viewer(): Promise<(box: HTMLElement, source: ViewerSource, o: ViewerOpts) => { readonly ready: Promise<void>; destroy(): void }>;
  /** Our picture fades in over the still. */
  fadeIn(host: HTMLElement): Promise<unknown>;
  /** ... and out again, then out of the page. */
  leave(host: HTMLElement): void;
};
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" ? v as Rec : {});
const CATALOG = "https://catalog.roblox.com/v1";
const NATIVE = ".catalog-item-card-animated-thumbnail-visible, .catalog-item-card-thumbnail-2d-hidden, .thumbnail-animation-container canvas, video";
const STILL = ".item-card-thumb-container .thumbnail-2d-container img, .rx-pi-pic img, .pic img, img.rx-th";
const FLAT = [2, 11, 12, 18]; // a flat texture needs a body; everything else gets the whole tile

export function createPreview(io: PreviewIO) {
  let rest = 0; // no previews before this time: Roblox said "too many", or nobody is signed in

  async function bundle(id: number, signal: AbortSignal): Promise<ViewerSource | undefined> {
    const { items } = await io.api(`${CATALOG}/bundles/${id}/details`, (r) => Array.isArray(r["items"]), signal), outfit = (items as unknown[]).map(rec).find((i) => i["type"] === "UserOutfit")?.["id"];
    if (typeof outfit !== "number" || !Number.isSafeInteger(outfit) || outfit <= 0) return;
    const av = await io.outfit(outfit, signal);
    return (av.assets ?? []).some((a) => previewable(a.assetType?.id)) ? renderBody(av) : undefined;
  }
  async function model(id: number, type: number, signal: AbortSignal): Promise<ViewerSource | undefined> {
    if (!previewable(type)) return;
    if (FLAT.includes(type)) { const av = buildItemAvatar(null, { id, assetTypeId: type }); return av ? renderBody(av) : undefined; }
    const t = await io.api(`https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${id}`, (r) => typeof r["state"] === "string" && !isDrawing(r["state"]), signal); // still being drawn: the next look asks again
    return t["state"] === "Completed" && typeof t["imageUrl"] === "string" ? t["imageUrl"] : undefined;
  }
  async function play(host: HTMLElement, { id, type }: ItemRef, hint: string, signal: AbortSignal): Promise<boolean> {
    let source: ViewerSource | undefined;
    if (type === "Bundle") source = await bundle(id, signal);
    else {
      const kind = hint === "EmoteAnimation" ? 61 : Number(hint) || Number(Object.keys(ASSET_NAME).find((k) => ASSET_NAME[+k] === hint)) || Number((await io.api(`${CATALOG}/catalog/items/${id}/details?itemType=Asset`, (r) => typeof r["assetType"] === "number", signal))["assetType"]);
      if (signal.aborted) return false;
      if (kind === 61) return io.emote(host, id, signal);
      source = await model(id, kind, signal);
    }
    if (!source || signal.aborted) return false;
    const mount = await io.viewer();
    if (signal.aborted) return false;
    const v = mount(host, source, { preview: true, rateLimitUi: false });
    signal.addEventListener("abort", () => v.destroy(), { once: true });
    await v.ready;
    return true;
  }

  return async function preview(card: HTMLElement, link: HTMLAnchorElement, ac: AbortController): Promise<void> {
    const { signal } = ac, stop = () => ac.abort(), href = link.href, ref = cardItem(href), type = card.dataset["assetType"], img = card.querySelector<HTMLImageElement>(STILL);
    const valid = () => card.isConnected && link.href === href && card.dataset["assetType"] === type && card.contains(link) && card.contains(img) && !card.querySelector(NATIVE);
    if (signal.aborted || Date.now() < rest || !ref || link.origin !== location.origin || !img || !valid() || !img.offsetWidth) return stop();
    const hint = type || (card.closest(".current-items") && /^#!\/emote-animations\b/.test(location.hash) ? "61" : "");
    const host = document.createElement("div");
    host.className = "rx-card-preview"; host.inert = true;
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:absolute;pointer-events:none;overflow:hidden;background:transparent;border-radius:inherit;opacity:0";
    img.after(host);
    const fit = () => Object.assign(host.style, { top: `${img.offsetTop}px`, left: `${img.offsetLeft}px`, width: `${img.offsetWidth}px`, height: `${img.offsetHeight}px` });
    fit();
    // only this card is watched: Roblox can start its own player, or use the card for another item
    const seen = new IntersectionObserver(([e]) => { if (!e?.isIntersecting) stop(); }), size = new ResizeObserver(fit);
    const changes = new MutationObserver((list) => { if (!valid() || !host.isConnected || list.some((r) => r.target === img && r.attributeName === "src")) stop(); });
    const late = setTimeout(stop, 12_000);
    let opacity: string | undefined;
    signal.addEventListener("abort", () => { clearTimeout(late); changes.disconnect(); size.disconnect(); seen.disconnect(); if (opacity !== undefined && img.style.opacity === "0") img.style.opacity = opacity; io.leave(host); }, { once: true });
    seen.observe(img); size.observe(img);
    changes.observe(card, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "src", "class", "data-asset-type"] });
    host.addEventListener("webglcontextlost", stop, { capture: true, signal });
    try {
      if (!await play(host, ref, hint, signal) || signal.aborted || !valid()) return stop();
      clearTimeout(late);
      opacity = img.style.opacity;
      host.style.opacity = "1";
      await io.fadeIn(host);
      if (!signal.aborted) img.style.opacity = "0";
    } catch (e) {
      const { status, kind, retryAfter } = rec(e);
      if (status === 429 || kind === "rate") rest = Date.now() + (Number(retryAfter) || 30) * 1000;
      if (status === 401 || kind === "login") rest = Date.now() + 30_000;
      stop();
    }
  };
}
