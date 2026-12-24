// The one file other areas may import from avatar: import { ... } from "./public". Nothing runs on import; the 3D viewer, the panels and every request load on first use.
// Give the `ctx` of your own feature: what you started ends with it.
import type { Ctx } from "../../core";
import type { Outfit } from "./look/read";
import type { Look } from "./look/types";
import { asAvatar3dError } from "./viewer/model.shared";
import type { ViewerApi } from "./viewer/types";
import type { Life } from "./net";
import { picked } from "./timed/picked.shared";

// ── looks: one shape for avatars and outfits ──
//   readAvatar(raw), readOutfitLook(raw)   Roblox's answer into a Look. Throws UnreadableError on anything it can't read whole: never act on that.
export { readAvatar, readOutfitLook, UnreadableError } from "./look/read";
export { colorList, groupAssets, isShowcaseAsset, lookToV2 } from "./look/groups";
export type { Outfit } from "./look/read";
export type { AvatarType, Colors, Look, Scales, WAsset } from "./look/types";

// ── what a look costs ── public item prices, not the viewer's own numbers. "" or null: unknown, show nothing.
export { classify, costBreakdown, costLabel, summarizeCost } from "./look/cost";
export type { CostSummary, PriceInfo, Priced } from "./look/cost";

/** Someone's worn avatar, or an outfit. Kept for a few minutes; same request at the same time is sent once. `fresh`: of now, for what is worn next. */
export const wornLook = async (ctx: Life, userId: number): Promise<Look> => (await import("./pieces/reads")).worn(ctx, userId);
export const outfitLook = async (ctx: Life, outfitId: number, fresh = false): Promise<Outfit> => (await import("./pieces/reads")).outfit(ctx, outfitId, fresh);

// ── 3D ──
//   const v = (await loadViewer()).mountViewer(ctx, box, renderBody(avatar));   await v.ready;
//   renderBody(lookToV2(look)) for a Look; buildItemAvatar(avatar | null, item) for "this item on that avatar" (null: can't be shown).
//   On an error: plainNote(e.kind, e.retryAfter) with e = asAvatar3dError(error).
/** Loads the viewer once. Rejects with Avatar3dError. */
export const loadViewer = (): Promise<ViewerApi> => import("./pieces/viewer").then((m) => m.viewer()).catch((e: unknown) => { throw asAvatar3dError(e); });
export { ASSET_NAME, asAvatar3dError, Avatar3dError, buildItemAvatar, definitionKey, failNote, mannequinAvatar, plainNote, previewable, renderBody } from "./viewer/model.shared";
export type { Fail, RenderBody, V2Avatar } from "./viewer/model.shared";
export type { Orbit, PreviewCam, ViewerApi, ViewerHandle, ViewerOpts, ViewerSource } from "./viewer/types";

/** Plays an emote on a grey body in `box` until `signal` ends. false: this one has no moving picture. Rejects on Roblox's "too many requests". */
export const playEmote = async (box: HTMLElement, assetId: number, signal: AbortSignal, still = false): Promise<boolean> => (await import("./pieces/emote")).play(box, assetId, signal, still);

// ── ready-made pieces ── each fills a host you placed in the page, and is gone with your ctx.
export type OutfitsOpts = {
  userId: number;
  prices(): boolean;
  /** "Outfits (12+)", when the number is known. */
  onLabel?(text: string): void;
  /** Hover card: the first six, as links to the profile. */
  compact?: boolean;
  /** Adds "Copy outfit" to an opened outfit. */
  onCopy?(outfitId: number): void;
  /** The window it stands in: closing that ends its requests and the 3D view. */
  life?: AbortSignal;
};
/** The outfit gallery of a user. */
export const outfitsPanel = async (ctx: Ctx, host: HTMLElement, o: OutfitsOpts): Promise<{ open(outfitId: number): void }> => {
  const { panel } = await import("./pieces/gallery"), signal = o.life && AbortSignal.any([ctx.signal, o.life]);
  return panel(signal ? { ...ctx, signal, undo: (run) => signal.addEventListener("abort", run, { once: true }) } : ctx, host, o);
};
/** Everything in a look, in groups, with its colours and a 3D button. */
export const lookPanel = async (ctx: Ctx, host: HTMLElement, look: Look, o: { prices(): boolean }): Promise<void> => (await import("./pieces/gallery")).look(ctx, host, look, o);

export type WearItem = { id: number; name: string; assetTypeId: number };
/** Wear / Take off for an item the viewer owns. It asks before anything changes. false: this kind can't be worn, or the avatar can't be read; `host` stays empty. */
export const wearControl = async (ctx: Ctx, host: HTMLElement, item: WearItem): Promise<boolean> => (await import("./pieces/wear")).item(ctx, host, item);
export type OfferLook = {
  title: string;
  /** Above the list of changes, like what is left out. */
  note?: string;
  /** Also save it as a new outfit with this name, after the same yes. Only once it is worn. */
  saveAs?: string;
  /** How that ended, one sentence for the user. */
  onSaved?(ok: boolean, text: string): void;
};
/** What happened, and one sentence for the user: show it, it also says when only a part went through. */
export type WearEnd = { state: WearOutcome; text: string };
/** Offers to wear a whole look: shows what would change, asks, then wears it. Call it from a real press. `life`: of the window it is asked in; once that is closed there is no question any more. */
export const offerLook = async (life: Life, look: Look, o: OfferLook): Promise<WearEnd> => (await import("./pieces/wear")).look(life, look, o);
/** Someone put on an outfit by hand on this game's page: Play does not ask for the outfit saved for that game before the next visit. */
export const keepOutfitFor = (placeId: number): void => { picked.place = placeId; };
/** unknown: Roblox did not answer, so it may have worked. Say that; never send it again by yourself. */
export type WearOutcome = "done" | "cancelled" | "refused" | "unknown";
