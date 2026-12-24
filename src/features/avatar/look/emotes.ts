// The eight emote slots of the in-game menu: read, change, say what differs, and the request. No network.
import { UnreadableError } from "./read";
import type { Step } from "./steps";
import { isObj, posInt } from "./types";

export const EMOTE_SLOTS = 8, EMOTE_ASSET_TYPE = 61;
export type Emote = { assetId: number; name: string };
/** Always eight. Index 0 is slot 1. */
export type EmoteSlots = (Emote | null)[];
export type EmoteChange = { slot: number; from: Emote | null; to: Emote | null };

const slotNo = (v: unknown): number | null => { const n = posInt(v); return n && n <= EMOTE_SLOTS ? n : null; };
export const emptyEmoteSlots = (): EmoteSlots => new Array<Emote | null>(EMOTE_SLOTS).fill(null);

/** `whole`: every row of the answer has its slot. */
function sort(raw: unknown): { slots: EmoteSlots; whole: boolean } {
  const slots = emptyEmoteSlots(), rows = isObj(raw) ? raw.emotes : null;
  if (!Array.isArray(rows)) return { slots, whole: false };
  let whole = true;
  for (const r of rows as unknown[]) {
    const row = isObj(r) ? r : {}, assetId = posInt(row.assetId ?? row.id), slot = slotNo(row.position), name = row.assetName ?? row.name;
    if (!assetId || !slot || slots[slot - 1]) { whole = false; continue; }
    slots[slot - 1] = { assetId, name: typeof name === "string" && name.trim() ? name.trim() : `#${assetId}` };
  }
  return { slots, whole };
}
/** To show them: what can't be read is left out. */
export const emotesFromAvatar = (raw: unknown): EmoteSlots => sort(raw).slots;
/** To plan a change: all eight are sent, so a row left out here would empty that slot. */
export function readEmotes(raw: unknown): EmoteSlots {
  const { slots, whole } = sort(raw);
  if (!whole) throw new UnreadableError("emote slots");
  return slots;
}

/** An emote that sits in another slot moves. */
export function setEmoteSlot(slots: EmoteSlots, slot: number, emote: Emote | null): EmoteSlots {
  const target = slotNo(slot);
  if (!target) throw new Error(`There is no emote slot ${slot}`);
  const next = [...slots];
  if (emote) for (const [i, e] of slots.entries()) if (e?.assetId === emote.assetId) next[i] = null;
  next[target - 1] = emote;
  return next;
}

export function diffEmotes(current: EmoteSlots, next: EmoteSlots): EmoteChange[] {
  const changes: EmoteChange[] = [];
  for (let slot = 1; slot <= EMOTE_SLOTS; slot++) {
    const from = current[slot - 1] ?? null, to = next[slot - 1] ?? null;
    if (from?.assetId !== to?.assetId) changes.push({ slot, from, to });
  }
  return changes;
}
export function describeEmoteChanges(changes: readonly EmoteChange[]): string[] {
  if (!changes.length) return ["Your emote slots stay as they are."];
  const said = (e: Emote | null) => (e ? e.name : "no emote");
  return changes.map((c) => `Slot ${c.slot}: ${said(c.from)} before, now ${said(c.to)}`);
}

/** Replaces all eight: a slot that is not listed becomes empty. */
export const emoteStep = (slots: EmoteSlots): Step => ({
  label: "Save emote slots", method: "PATCH", url: "https://avatar.roblox.com/v4/avatar",
  body: { updateTypes: ["UpdateEmotes"], avatarDefinition: { updateAvatarConfig: { emoteRequestModels: slots.flatMap((e, i) => (e ? [{ assetId: e.assetId, position: i + 1 }] : [])) } } },
});

/** A 200 can be a no. Anything in a list of refused ones is a no, also when its id can't be read. */
export function parseEmoteResult(answer: unknown): { ok: boolean; invalid: number[] } {
  if (!isObj(answer)) return { ok: false, invalid: [] };
  const lists = [isObj(answer.validation) ? answer.validation.invalidEmotes : answer.validation, answer.invalidAssets].map((l) => l ?? []);
  const refused = lists.flatMap((l): unknown[] => (Array.isArray(l) ? l : [l])); // no list at all: can't be read, so it counts as a no
  const ids = refused.map((r) => posInt(isObj(r) ? r.assetId ?? r.id : r)).filter((id) => id !== null);
  return { ok: answer.success === true && !refused.length, invalid: [...new Set(ids)] };
}
