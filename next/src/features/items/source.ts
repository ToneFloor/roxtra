// What the 3D view shows, asked of Roblox. Every question takes the life of the picture being built, so closing or switching ends all of them.
import { sleep, type Life } from "../../core/net";
import { buildItemAvatar, lookToV2, outfitLook, previewable, renderBody, wornLook, type V2Avatar, type ViewerSource } from "../avatar/public";
import { asker, statusOf } from "./ask";
import { detailsOf } from "./data";
import type { ItemRef } from "./parse.shared";
import { needsBody, outfitIn, parseModelState, type Mode } from "./stages";

export type Kind = { is: "asset"; type: number } | { is: "emote" | "bundle" | "none" };
const NONE = "3D preview is not available for this kind of item.";
/** Not a failure: there is nothing to show. */
export class Cannot extends Error {}

/** `drawn`: the type Roblox's page already says, or 0. */
export async function kindOf(life: Life, item: ItemRef, drawn: number): Promise<Kind> {
  if (item.type === "Bundle") return { is: "bundle" };
  const type = drawn > 0 ? drawn : (await detailsOf(asker(life), item)).assetType ?? 0;
  return type === 61 ? { is: "emote" } : previewable(type) ? { is: "asset", type } : { is: "none" };
}
/** Roblox's own 3D model of one item. null: it has none, or it is not ready after 9 seconds. */
async function model(life: Life, id: number): Promise<string | null> {
  for (let i = 0; i < 6; i++) {
    const r = await asker(life)(`https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${id}`, { parse: parseModelState, private: true, fresh: i > 0, retry: false }).catch((e: unknown) => { if ([401, 403, 429].includes(statusOf(e))) throw e; return null; });
    life.signal.throwIfAborted();
    if (r !== "wait") return r;
    await sleep(life, 1500);
  }
  return null;
}
export async function sourceOf(life: Life, item: ItemRef, k: Kind, mode: Mode, viewer: number | null): Promise<{ src: ViewerSource; note: string }> {
  const me = async (): Promise<V2Avatar> => { if (!viewer) throw Object.assign(new Error("signed out"), { status: 401 }); return lookToV2(await wornLook(life, viewer)); };
  if (k.is === "bundle") {
    const outfit = await asker(life)(`https://catalog.roblox.com/v1/bundles/${item.id}/details`, { parse: outfitIn, maxAge: 300_000 }), own = outfit ? lookToV2((await outfitLook(life, outfit)).look) : null;
    const parts = (own?.assets ?? []).filter((a) => previewable(a.assetType?.id));
    if (!own || !parts.length) throw new Cannot(NONE);
    if (mode === "item") return { src: renderBody(own), note: "" };
    const on = parts.reduce<V2Avatar>((av, a) => buildItemAvatar(av, { id: a.id, assetTypeId: a.assetType!.id }) ?? av, await me());
    return { src: renderBody(on), note: "The bundle on your avatar. Your body colours stay." };
  }
  if (k.is !== "asset") throw new Cannot(NONE);
  if (mode === "me") {
    const mine = await me(), on = buildItemAvatar(mine, { id: item.id, assetTypeId: k.type });
    if (!on) throw new Cannot(NONE);
    return { src: renderBody(on), note: mine.assets?.some((a) => a.id === item.id) ? "You are already wearing this item." : "" };
  }
  const own = needsBody(k.type) ? null : await model(life, item.id);
  if (own) return { src: own, note: "" };
  const on = buildItemAvatar(null, { id: item.id, assetTypeId: k.type });
  if (!on) throw new Cannot(NONE);
  return { src: renderBody(on), note: "" };
}
