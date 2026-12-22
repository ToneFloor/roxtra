// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (emote slots ~6525-6551), src/main-1.js 32552-32576 (the request).
// The eight emote slots. An emote sits in one slot only.
import { UnreadableError } from "./read";
import type { Step } from "./steps";
import { isObj, posInt } from "./types";

export const EMOTE_SLOTS = 8, EMOTE_ASSET_TYPE = 61;
export type Emote = { assetId: number; name: string };
/** Index 0 is slot 1. */
export type EmoteSlots = (Emote | null)[];
export const emptyEmoteSlots = (): EmoteSlots => Array.from({ length: EMOTE_SLOTS }, () => null);
export const validEmoteSlot = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= EMOTE_SLOTS;

/** From GET v2/avatar/avatar. Lenient, for showing: bad rows are left out. */
export function emotesFromAvatar(raw: unknown): EmoteSlots {
  const out = emptyEmoteSlots();
  for (const r of isObj(raw) && Array.isArray(raw.emotes) ? raw.emotes as unknown[] : []) {
    if (!isObj(r)) continue;
    const id = posInt(r.assetId ?? r.id), pos = r.position, name = r.assetName || r.name;
    if (id && validEmoteSlot(pos) && !out[pos - 1]) out[pos - 1] = { assetId: id, name: typeof name === "string" && name ? name : `#${id}` };
  }
  return out;
}
/** The same, for planning a change. The request replaces all eight slots, so one row we can't read would empty a slot: that is an error. */
export function readEmotes(raw: unknown): EmoteSlots {
  const rows = isObj(raw) ? raw.emotes : undefined;
  if (!Array.isArray(rows)) throw new UnreadableError("emotes");
  const out = emotesFromAvatar(raw);
  if (out.filter(Boolean).length !== rows.length) throw new UnreadableError("emotes");
  return out;
}
/** null empties the slot. An emote that is in another slot moves. */
export function setEmoteSlot(slots: EmoteSlots, slot: number, emote: Emote | null): EmoteSlots {
  if (!validEmoteSlot(slot)) throw new Error(`bad emote slot: ${slot}`);
  return slots.map((s, i) => i === slot - 1 ? emote && { assetId: emote.assetId, name: emote.name } : emote && s?.assetId === emote.assetId ? null : s);
}
export type EmoteChange = { slot: number; from: Emote | null; to: Emote | null };
export const diffEmotes = (cur: EmoteSlots, next: EmoteSlots): EmoteChange[] =>
  emptyEmoteSlots().map((_, i) => ({ slot: i + 1, from: cur[i] ?? null, to: next[i] ?? null })).filter((c) => c.from?.assetId !== c.to?.assetId);
export const describeEmoteChanges = (ch: readonly EmoteChange[]): string[] => ch.length ? ch.map((c) => `Slot ${c.slot}: ${c.from?.name ?? "empty"} to ${c.to?.name ?? "empty"}`) : ["Nothing would change."];
/** All eight at once: a slot that is not listed becomes empty. */
export function emoteStep(slots: EmoteSlots): Step {
  const emoteRequestModels = slots.flatMap((s, i) => (s ? [{ assetId: s.assetId, position: i + 1 }] : []));
  return { label: `Set emote slots (${emoteRequestModels.length} filled)`, method: "PATCH", url: "https://avatar.roblox.com/v4/avatar", body: { updateTypes: ["UpdateEmotes"], avatarDefinition: { updateAvatarConfig: { emoteRequestModels } } } };
}
/** Only `success: true` counts. */
export function parseEmoteResult(res: unknown): { ok: boolean; invalid: number[] } {
  const r = isObj(res) ? res : {}, v = isObj(r.validation) ? r.validation : {}, list = (x: unknown): unknown[] => Array.isArray(x) ? x : [];
  const invalid = [...list(v.invalidEmotes), ...list(r.invalidAssets)].map((x) => isObj(x) ? x.assetId ?? x.id : null).filter((n): n is number => typeof n === "number");
  return { ok: r.success === true && invalid.length === 0, invalid };
}
