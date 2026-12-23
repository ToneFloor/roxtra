// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (outfit rotator rules 201296-201584, runner 143867-143923).
// Outfit rotator: when it runs, what comes next, and for whom. The saved shape is 0.8.0's.
import { clock } from "../../../core/format";
import { isObj, posInt } from "./types";

export const ROTATOR_KEY = "roxtra.outfitRotator";
export const ROTATION_INTERVALS: readonly number[] = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440]; // minutes
export const DEFAULT_INTERVAL = 60, MAX_INTERVAL = 1440, MIN_ROTATION_OUTFITS = 2, MAX_ROTATION_OUTFITS = 100;
/** Never in the first seconds of a page, and tabs don't all wake together. */
export const ROTATOR_MIN_DELAY_MS = 20_000, ROTATOR_JITTER_MS = 5_000;
/** After claiming a turn a tab waits, reads again, and only goes on if its claim is still there. */
export const ROTATOR_CLAIM_WAIT_MS = 1_500, ROTATOR_CLAIM_STALE_MS = 60_000;
export type RotatorState = {
  enabled: boolean; userId: number; outfitIds: number[]; intervalMinutes: number;
  lastRotatedAt: number; lastOutfitId: number | null; lastOutfitName: string | null; lastResult: "worn" | "failed" | null; claim: string | null;
};
export const DEFAULT_ROTATOR: RotatorState = { enabled: false, userId: 0, outfitIds: [], intervalMinutes: DEFAULT_INTERVAL, lastRotatedAt: 0, lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null };
/** The next allowed interval up. */
export const clampInterval = (n: unknown): number => (typeof n !== "number" || !Number.isFinite(n) ? DEFAULT_INTERVAL : ROTATION_INTERVALS.find((v) => v >= n) ?? MAX_INTERVAL);
export function normalizeRotator(raw: unknown): RotatorState {
  if (!isObj(raw)) return { ...DEFAULT_ROTATOR, outfitIds: [] };
  const ids = Array.isArray(raw.outfitIds) ? raw.outfitIds.map(posInt).filter((n): n is number => !!n) : [];
  return {
    enabled: raw.enabled === true, userId: posInt(raw.userId) ?? 0, outfitIds: [...new Set(ids)].slice(0, MAX_ROTATION_OUTFITS), intervalMinutes: clampInterval(raw.intervalMinutes),
    lastRotatedAt: typeof raw.lastRotatedAt === "number" && Number.isFinite(raw.lastRotatedAt) ? raw.lastRotatedAt : 0,
    lastOutfitId: posInt(raw.lastOutfitId), lastOutfitName: typeof raw.lastOutfitName === "string" ? raw.lastOutfitName : null,
    lastResult: raw.lastResult === "worn" || raw.lastResult === "failed" ? raw.lastResult : null, claim: typeof raw.claim === "string" ? raw.claim : null,
  };
}
/** Asked right before each change, with the account Roblox reports now. "stop": somebody else is signed in, switch off. "wait": we don't know, skip this turn. */
export const rotatorAccountCheck = (ownerId: number, signedIn: number | null | undefined): "go" | "stop" | "wait" =>
  !(ownerId > 0) ? "stop" : !signedIn ? "wait" : signedIn === ownerId ? "go" : "stop";
export const isRotationActive = (s: RotatorState): boolean => s.enabled && s.userId > 0 && s.outfitIds.length >= MIN_ROTATION_OUTFITS;
export const nextRotationAt = (s: RotatorState): number | null => (isRotationActive(s) ? s.lastRotatedAt + s.intervalMinutes * 60_000 : null);
export function pickNextOutfitId(s: RotatorState): number | null {
  const at = s.lastOutfitId === null ? -1 : s.outfitIds.indexOf(s.lastOutfitId);
  return s.outfitIds[(at + 1) % s.outfitIds.length] ?? null;
}
/** A tab has the turn right now. Its claim starts with the time: one older than a minute is a dead tab's. */
export const isRotating = (s: RotatorState, now: number): boolean => Math.abs(now - parseFloat(s.claim ?? "")) < ROTATOR_CLAIM_STALE_MS;
/** A last change that lies ahead: the clock was wrong then and is right again. It must not hold up the next one. */
const dueAt = (s: RotatorState, now: number): number | null => (s.lastRotatedAt > now + ROTATOR_CLAIM_STALE_MS && isRotationActive(s) ? now : nextRotationAt(s));
export function isRotationDue(s: RotatorState, now: number): boolean {
  const at = dueAt(s, now);
  return at !== null && !(now < at) && !isRotating(s, now);
}
/** How the last turn went: the badge and the tab say the same. With a claim (a time and a name) still there it goes on, or its page went away: the worst is saved, but not sure. */
export const lastTurn = (s: RotatorState): string => s.lastResult === "failed" ? s.lastOutfitName ? s.claim?.includes(" ") ? `${s.lastOutfitName} may be only partly on` : `only part of ${s.lastOutfitName} is on` : "last outfit skipped" : s.lastOutfitName ? `now ${s.lastOutfitName}` : "";
/** null: nothing runs, so no timer at all. While another tab has the turn: a look after a minute, because that tab can be gone by then. */
export function rotatorDelayMs(s: RotatorState, now: number, rand: number = Math.random()): number | null {
  const at = dueAt(s, now);
  return at === null ? null : (isRotating(s, now) ? ROTATOR_CLAIM_STALE_MS : Math.max(at - now, ROTATOR_MIN_DELAY_MS)) + rand * ROTATOR_JITTER_MS;
}
export const intervalLabel = (m: number): string => (m === 60 ? "every hour" : m === 1440 ? "every day" : m > 60 ? `every ${m / 60} hours` : `every ${m} minutes`);
/** Fewer than two left: it switches itself off. */
export function toggleRotationOutfit(s: RotatorState, id: number): { outfitIds: number[]; enabled: boolean } {
  const outfitIds = s.outfitIds.includes(id) ? s.outfitIds.filter((x) => x !== id) : [...s.outfitIds, id].slice(0, MAX_ROTATION_OUTFITS);
  return { outfitIds, enabled: s.enabled && outfitIds.length >= MIN_ROTATION_OUTFITS };
}
export function rotatorConfirmLines(minutes: number, names: readonly string[], now: number): string[] {
  return [
    `This will change your Roblox avatar ${intervalLabel(minutes)} (every ${minutes} minutes), wearing your chosen outfits one after another: ${names.join(", ")}.`,
    `The first change is at ${clock(now + minutes * 60_000)}. Nothing changes right now.`,
    "It only runs while a Roblox tab is open and logged in as you. Stop it any time from the Outfit rotator tab or the badge on any Roblox page.",
  ];
}
