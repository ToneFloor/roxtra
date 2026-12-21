// What every background check gets from the worker: requests, settings, storage and pop-ups.
import { hides, type Part } from "../../../core/privacy"; // not core/worker: public.ts also names this file, and pages can load that
import type { Snapshot } from "../../../core/worker";
import { hidden, inQuietHours, limitNotes, type Note } from "./model";

export type Get = Snapshot["get"];
export type Job = {
  user: number; now: number; get: Get;
  /** A request that changes nothing, with the user's own session. Rejects with an ApiError. `body`: sent as POST. */
  ask(url: string, body?: unknown): Promise<unknown>;
};
type Kind = "friend" | "message" | "trade" | "item";
const COVER = { friend: "Friend activity", message: "New message", trade: "Trade update" } as const;
const PRIVATE: Record<Kind, readonly Part[]> = { friend: ["friends"], message: ["chat", "friends"], trade: ["trades", "friends"], item: [] };
const MAX_SHOWN = 5;

/** Streamer mode covers this kind. When that can't be found out it counts as covered: better no name than one on a stream. */
function covered(get: Get, kind: Kind): boolean { try { return PRIVATE[kind].some((p) => hides(p, get)); } catch { return true; } }

/** Everything was saved before this runs, so a worker that is shut down here can miss a pop-up but never show one twice. */
export async function show({ get, now }: Job, kind: Kind, notes: readonly Note[]): Promise<void> {
  if (!notes.length || !chrome.notifications || (get("notify.quiet") && inQuietHours(now, get("notify.quietFrom"), get("notify.quietTo")))) return;
  const cover = kind !== "item" && covered(get, kind) ? COVER[kind] : null;
  for (const n of limitNotes(notes, MAX_SHOWN, now)) {
    const { id, title, message } = cover ? hidden(n, cover) : n;
    await chrome.notifications.create(id, { type: "basic", iconUrl: chrome.runtime.getURL("icons/128.png"), title, message }).catch(() => {}); // refused: nothing to do about it
  }
}
