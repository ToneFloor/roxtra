// The one file other areas may import from avatar. Nothing runs on import; the 3D viewer, the panels and every request load on first use.
// Give the `ctx` of your own feature: what you started ends with it.
import type { Ctx } from "../../core";
import { late } from "./late.shared";
import type { Outfit } from "./look/read";
import type { Look } from "./look/types";
import { asAvatar3dError } from "./viewer/model.shared";
import type { ViewerApi } from "./viewer/types";

// ── looks: one shape for avatars and outfits ──
//   readAvatar(raw), readOutfitLook(raw)   Roblox's answer into a Look. Throws UnreadableError on anything it can't read whole: never act on that.
export { readAvatar, readOutfitLook, UnreadableError } from "./look/read";
export { colorList, groupAssets, isShowcaseAsset, lookToV2 } from "./look/groups";
export type { Outfit } from "./look/read";
export type { AvatarType, Colors, Look, Scales, WAsset } from "./look/types";

// ── what a look costs ── public item prices, not the viewer's own numbers. "" or null: unknown, show nothing.
export { classify, costBreakdown, costLabel, formatRobux, summarizeCost } from "./look/cost";
export type { CostSummary, PriceInfo, Priced } from "./look/cost";

/** Someone's worn avatar, or an outfit. Kept for a few minutes; same request at the same time is sent once. */
export const wornLook = async (ctx: Ctx, userId: number): Promise<Look> => (await late("reads")).worn(ctx, userId);
export const outfitLook = async (ctx: Ctx, outfitId: number): Promise<Outfit> => (await late("reads")).outfit(ctx, outfitId);

// ── 3D ──
//   const v = (await loadViewer()).mountViewer(ctx, box, renderBody(avatar));   await v.ready;
//   renderBody(lookToV2(look)) for a Look; buildItemAvatar(avatar | null, item) for "this item on that avatar" (null: can't be shown).
//   On an error: plainNote(e.kind, e.retryAfter) with e = asAvatar3dError(error).
/** Loads the viewer once. Rejects with Avatar3dError. */
export const loadViewer = (): Promise<ViewerApi> => late("viewer").catch((e: unknown) => { throw asAvatar3dError(e); });
export { ASSET_NAME, asAvatar3dError, Avatar3dError, buildItemAvatar, definitionKey, failNote, mannequinAvatar, plainNote, previewable, renderBody } from "./viewer/model.shared";
export type { Fail, RenderBody, V2Avatar } from "./viewer/model.shared";
export type { Orbit, PreviewCam, ViewerApi, ViewerHandle, ViewerOpts, ViewerSource } from "./viewer/types";

/** Plays an emote on a grey body in `box` until `signal` ends. false: this one has no moving picture. Rejects on Roblox's "too many requests". */
export const playEmote = async (box: HTMLElement, assetId: number, signal: AbortSignal): Promise<boolean> => (await late("emote")).play(box, assetId, signal);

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
};
/** The outfit gallery of a user. */
export const outfitsPanel = async (ctx: Ctx, host: HTMLElement, o: OutfitsOpts): Promise<{ open(outfitId: number): void }> => (await late("outfits")).panel(ctx, host, o);
/** Everything in a look, in groups, with its colours and a 3D button. */
export const lookPanel = async (ctx: Ctx, host: HTMLElement, look: Look, o: { prices(): boolean }): Promise<void> => (await late("outfits")).look(ctx, host, look, o);

export type WearItem = { id: number; name: string; assetTypeId: number };
/** Wear / Take off for an item the viewer owns. It asks before anything changes. false: this kind can't be worn, or the avatar can't be read; `host` stays empty. */
export const wearControl = async (ctx: Ctx, host: HTMLElement, item: WearItem): Promise<boolean> => (await late("wear")).item(ctx, host, item);
/** Offers to wear a whole look: shows what would change, asks, then wears it. Call it from a real press. Resolves to what happened. */
export const offerLook = async (ctx: Ctx, look: Look, o: { title: string }): Promise<WearOutcome> => (await late("wear")).look(ctx, look, o);
/** unknown: Roblox did not answer, so it may have worked. Say that; never send it again by yourself. */
export type WearOutcome = "done" | "cancelled" | "refused" | "unknown";

/** What each piece gives. For this area's own features. */
export type LateParts = {
  reads: { worn(ctx: Ctx, userId: number): Promise<Look>; outfit(ctx: Ctx, outfitId: number): Promise<Outfit> };
  viewer: ViewerApi;
  emote: { play(box: HTMLElement, assetId: number, signal: AbortSignal): Promise<boolean> };
  outfits: { panel(ctx: Ctx, host: HTMLElement, o: OutfitsOpts): { open(outfitId: number): void }; look(ctx: Ctx, host: HTMLElement, look: Look, o: { prices(): boolean }): void };
  wear: { item(ctx: Ctx, host: HTMLElement, item: WearItem): Promise<boolean>; look(ctx: Ctx, look: Look, o: { title: string }): Promise<WearOutcome> };
};
