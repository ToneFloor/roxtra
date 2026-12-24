// Outfits with deleted items: which items are gone, and a picture without them. Reads only; asks Roblox for one picture at a time.
import { isDrawing } from "../../../core/again";
import { batch } from "../../../core/net";
import { readFor, updateFor } from "../../../core/store";
import { cleanImgStore, imageOk, putImage, sameDefinition, type ImgStore } from "../look/imgstore";
import { parseStates, repairBody, statesKnown, unavailableAssets } from "../look/repair";
import type { Outfit } from "../look/read";
import type { WAsset } from "../look/types";
import { read, viewer, type Life } from "../net";
import { definitionKey } from "../viewer/model.shared";
import { getOutfit } from "./avatar.shared";
import { renderAvatar } from "./render.shared";

/** Roblox's word for the picture of an item: "Completed", "Blocked"... A word for "still drawing" is never kept. */
const states = (kind: "users/outfits" | "assets", param: string) => batch<number, string>({ max: 100, wait: 40, maxAge: 600_000,
  load: (life, ids) => read(life, `https://thumbnails.roblox.com/v1/${kind}?${param}=${ids.join(",")}&size=150x150&format=Webp`, { parse: parseStates, maxAge: 0 })
    .then((m) => new Map([...m].filter(([, s]) => !isDrawing(s)))) });
const outfitStates = states("users/outfits", "userOutfitIds"), assetStates = states("assets", "assetIds");
/** null: not known (yet). */
export const outfitState = (life: Life, id: number): Promise<string | null> => outfitStates(life, id);

export type Inspection = { outfit: Outfit; bad: WAsset[] };
/** Rejects while Roblox can't say something about every item: "no answer" is not "healthy". */
export async function inspect(life: Life, id: number): Promise<Inspection> {
  const outfit = await getOutfit(life, id), all = outfit.look.assets;
  const known = new Map((await Promise.all(all.map(async (a) => [a.id, await assetStates(life, a.id)] as const))).flatMap(([a, s]) => (s ? [[a, s] as const] : [])));
  if (!statesKnown(all, known)) throw new Error("Not every item is known yet");
  return { outfit, bad: unavailableAssets(all, known) };
}

const KEY = "roxtra.outfitRepair.img", TAB = "rx.outfitRepair.img";
const inTab = (now: number): ImgStore => { try { return cleanImgStore(JSON.parse(sessionStorage.getItem(TAB) ?? "null"), now); } catch { return {}; } };
const keepInTab = (s: ImgStore) => { try { sessionStorage.setItem(TAB, JSON.stringify(s)); } catch { /* storage is blocked or full */ } };
/** The outfit without its lost items: kept, or built by Roblox once. Never rejects. */
export async function repairedPicture(life: Life, { outfit, bad }: Inspection, stop: () => boolean): Promise<{ url: string } | { why: string }> {
  const uid = viewer(), body = repairBody(outfit.look, bad), key = definitionKey(body), now = Date.now(), id = outfit.id;
  if (!uid) return { why: "login" };
  const hit = sameDefinition(inTab(now), id, key) ?? sameDefinition(cleanImgStore((await readFor(uid, [KEY]).catch(() => ({} as Record<string, unknown>)))[KEY], now), id, key);
  if (hit) { keepInTab(putImage(inTab(now), id, key, hit, now)); return { url: hit }; }
  const r = await renderAvatar(life, body, stop);
  if ("fail" in r) return { why: r.state ? `state ${r.state.slice(0, 40)}` : r.fail };
  if (!imageOk(r.url)) return { why: "address" };
  keepInTab(putImage(inTab(now), id, key, r.url, now));
  await updateFor(uid, [KEY], (have) => ({ [KEY]: putImage(cleanImgStore(have[KEY], now), id, key, r.url, now) })).catch(() => null); // only a cache
  return { url: r.url };
}
