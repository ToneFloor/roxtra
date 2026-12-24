// The outfit rotator's rules: when a change is due, which outfit is next, for which account, and the words about it. Only computes; the time is handed in.
import { clock } from "../../../core/format";
import { isObj, posInt } from "./types";

export const ROTATOR_KEY = "roxtra.outfitRotator";
/** Minutes, rising. More may come; one that somebody saved never goes. */
export const ROTATION_INTERVALS: readonly number[] = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440];
export const DEFAULT_INTERVAL = 60, MAX_INTERVAL = 1440, MIN_ROTATION_OUTFITS = 2, MAX_ROTATION_OUTFITS = 100;
/** Who opens a page only to click on has left by then. */
export const ROTATOR_MIN_DELAY_MS = 15_000;
/** So that tabs opened together don't wake together. */
export const ROTATOR_JITTER_MS = 5000;
/** Between taking a turn and the look if it is still ours: storage reaches every tab within that. */
export const ROTATOR_CLAIM_WAIT_MS = 1500;
/** Reading an outfit can take two lost answers and a wait for another change. Older than this: the tab is gone. */
export const ROTATOR_CLAIM_STALE_MS = 120_000;
const MINUTE = 60_000;
/** A last change further ahead than this was saved with a wrong clock. */
const AHEAD = MINUTE;

export type RotatorState = {
  enabled: boolean;
  /** The account that pressed Start. 0: nobody. */
  userId: number;
  outfitIds: number[];
  intervalMinutes: number;
  /** The last change, or Start. 0: never. */
  lastRotatedAt: number;
  lastOutfitId: number | null;
  /** null also when nothing of it is known to be on. */
  lastOutfitName: string | null;
  lastResult: "worn" | "failed" | null;
  /** "<ms> <name>": a tab has the turn. A small number alone: turns lost in a row before anything was sent. */
  claim: string | null;
};

export const clampInterval = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? ROTATION_INTERVALS.find((m) => m >= n) ?? MAX_INTERVAL : DEFAULT_INTERVAL);
export function normalizeRotator(raw: unknown): RotatorState {
  const r: Record<string, unknown> = isObj(raw) ? raw : {}, at = r["lastRotatedAt"], name = r["lastOutfitName"], how = r["lastResult"], claim = r["claim"], ids = r["outfitIds"];
  return {
    enabled: r["enabled"] === true, userId: posInt(r["userId"]) ?? 0,
    outfitIds: [...new Set(Array.isArray(ids) ? ids.flatMap((x: unknown) => posInt(x) ?? []) : [])].slice(0, MAX_ROTATION_OUTFITS),
    intervalMinutes: clampInterval(r["intervalMinutes"]), lastRotatedAt: typeof at === "number" && Number.isFinite(at) && at > 0 ? at : 0,
    lastOutfitId: posInt(r["lastOutfitId"]) ?? null, lastOutfitName: typeof name === "string" ? name : null,
    lastResult: how === "worn" || how === "failed" ? how : null, claim: typeof claim === "string" ? claim : null,
  };
}
export const DEFAULT_ROTATOR: RotatorState = { enabled: false, userId: 0, outfitIds: [], intervalMinutes: DEFAULT_INTERVAL, lastRotatedAt: 0, lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null };

/** `signedIn` null or undefined: Roblox doesn't say. */
export const rotatorAccountCheck = (ownerId: number, signedIn: number | null | undefined): "go" | "stop" | "wait" => (!ownerId ? "stop" : signedIn == null ? "wait" : signedIn === ownerId ? "go" : "stop");
const enough = (ids: readonly number[]): boolean => ids.length >= MIN_ROTATION_OUTFITS;
/** When the interval is over, also for a rotation that is off. */
const overAt = ({ lastRotatedAt, intervalMinutes }: RotatorState): number => lastRotatedAt + MINUTE * intervalMinutes;
export function isRotationActive({ outfitIds, userId, enabled }: RotatorState): boolean {
  if (!enabled || userId <= 0) return false;
  return enough(outfitIds);
}
export function nextRotationAt(s: RotatorState): number | null {
  if (!isRotationActive(s)) return null;
  return overAt(s);
}
/** The one after the last tried. Not in the list (any more): indexOf gives -1, so the first. */
export const pickNextOutfitId = (s: RotatorState): number | null => s.outfitIds[(s.lastOutfitId === null ? 0 : s.outfitIds.indexOf(s.lastOutfitId) + 1) % s.outfitIds.length] ?? null;

/** When a tab took the turn, null when the claim is none. */
const claimedAt = (s: RotatorState): number | null => { const t = /^(\d+) ./.exec(s.claim ?? "")?.[1]; return t ? Number(t) : null; };
export const isRotating = (s: RotatorState, now: number): boolean => { const t = claimedAt(s); return t !== null && Math.abs(now - t) < ROTATOR_CLAIM_STALE_MS; };
/** ms until the interval is over, 0 or less when it is. */
const left = (s: RotatorState, now: number): number => (s.lastRotatedAt > now + AHEAD ? 0 : overAt(s) - now);
export const isRotationDue = (s: RotatorState, now: number): boolean => isRotationActive(s) && left(s, now) <= 0 && !isRotating(s, now);
/** How long a tab waits before it tries. null: no timer at all. */
export const rotatorDelayMs = (s: RotatorState, now: number, rand = Math.random()): number | null =>
  isRotationActive(s) ? (isRotating(s, now) ? ROTATOR_CLAIM_STALE_MS : Math.max(left(s, now), ROTATOR_MIN_DELAY_MS)) + rand * ROTATOR_JITTER_MS : null;

/** How the last turn went, for a line whose pieces are parted by " · ". "": nothing to say. */
export function lastTurn(s: RotatorState): string {
  const { lastResult: how, lastOutfitName: name } = s;
  if (!how) return "";
  if (how === "worn") return name ? `"${name}" is on` : "last change worked";
  if (!name) return "last change failed or could not be confirmed"; // refused, passed over or no answer: the state does not say which
  return claimedAt(s) === null ? `only part of "${name}" is on` : `"${name}" may be only partly on`;
}
export const intervalLabel = (m: number): string => (m < 60 ? `Every ${m} minutes` : m === 60 ? "Every hour" : m < 1440 ? `Every ${m / 60} hours` : "Every day");

export function toggleRotationOutfit(s: RotatorState, id: number): Pick<RotatorState, "outfitIds" | "enabled"> {
  const { outfitIds: was } = s, outfitIds = was.includes(id) ? was.filter((x) => x !== id) : was.length < MAX_ROTATION_OUTFITS ? [...was, id] : [...was];
  return { outfitIds, enabled: s.enabled && enough(outfitIds) };
}
/** What the user says yes to before Start, one sentence per list entry. */
export const rotatorConfirmLines = (minutes: number, names: readonly string[], now: number): string[] => [
  `${intervalLabel(minutes)}, it changes your Roblox avatar to the next outfit.`,
  `The order: ${names.join(", ")}. Then it starts over.`,
  `Nothing changes right now. The first change comes at ${clock(now + minutes * MINUTE)}${minutes < MAX_INTERVAL ? "" : " tomorrow"}.`,
  "It only runs while a Roblox tab is open and signed in to this account.",
  'You can stop it at any time, in the tab "Outfit rotator" or on the badge at the bottom of every Roblox page.',
];
