// The rules for the items you own: where a page of them is, the filter, how many pages load by themselves, and the random outfit.
import { noTies } from "./plan";
import { needId, type WAsset } from "./types";

export type OwnedItem = { id: number; name: string; typeId: number; typeName: string; /** A name. */ creator?: string };

/** 50 a page, as Roblox's own page asks. */
export function inventoryUrl(assetTypeId: number, token?: string | null): string {
  const q = new URLSearchParams({ sortOption: "1", pageLimit: "50", "itemCategories[0].ItemType": "Asset", "itemCategories[0].ItemSubType": String(needId(assetTypeId, "item kind")) });
  if (token) q.set("pageToken", token);
  return `https://avatar.roblox.com/v1/avatar-inventory?${q}`;
}
export const MAX_AUTO_PAGES = 2;
/** `pages`: how many of this kind already came by themselves. */
export const autoLoadAllowed = (pages: number): boolean => pages < MAX_AUTO_PAGES;

const plain = (text?: string | null): string => (text ?? "").trim().toLowerCase();
/** `typeId` 0: all kinds. `q`: part of the name, or the whole id. */
export function filterItems(items: readonly OwnedItem[], f: { q: string; typeId: number; creator: string }): OwnedItem[] {
  const text = plain(f.q), maker = plain(f.creator), rules: ((i: OwnedItem) => boolean)[] = [];
  if (f.typeId) rules.push((i) => i.typeId === f.typeId);
  if (text) rules.push((i) => `${i.id}` === text || plain(i.name).includes(text));
  if (maker) rules.push((i) => plain(i.creator).includes(maker));
  return items.filter((i) => rules.every((fits) => fits(i)));
}

// ── the random outfit ──
/** One kind of item and what can be picked for it. */
export type RollSlot = { typeId: number; typeName: string; pool: readonly WAsset[] };
/** Like a card from a shuffled pack: a taken one is laid aside and the next is drawn. Only taken ones: the first of them. */
function draw(pool: readonly WAsset[], taken: (a: WAsset) => boolean, rng: () => number): WAsset | undefined {
  const pack = [...pool];
  let aside: WAsset | undefined;
  while (pack.length) {
    const card = pack.splice(Math.min(Math.floor(rng() * pack.length), pack.length - 1), 1)[0]!;
    if (!taken(card)) return card;
    aside ??= card;
  }
  return aside;
}
/** One item for each slot; `locked` (by kind) keeps its own. No item twice while its pool has another. */
export function rollSlots(slots: readonly RollSlot[], locked: ReadonlyMap<number, WAsset>, rng: () => number = Math.random): WAsset[] {
  const result = slots.map((s) => locked.get(s.typeId)); // the locked ones first, so that no slot before them draws the same
  slots.forEach(({ pool }, n) => { result[n] ??= draw(pool, (card) => result.some((a) => a?.id === card.id), rng); });
  return result.flatMap((a) => a ?? []);
}
/** The winners instead of everything worn of the slots' kinds. Roblox refuses the whole list when hair or a layer has no order, and picked items have none: noTies gives it. */
export function applyRoll(current: readonly WAsset[], slots: readonly RollSlot[], winners: readonly WAsset[]): WAsset[] {
  const rest = current.filter(({ assetType }) => slots.every(({ typeId }) => typeId !== assetType.id));
  return noTies(rest.concat(winners));
}
