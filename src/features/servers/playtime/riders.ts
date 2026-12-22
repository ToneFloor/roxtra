// Others who want to know where people are, once a minute: their ids go into the playtime check's one request. Worker only.
import type { Snapshot } from "../../../core/worker";

export type Rider = {
  /** Stored keys that can change `ids`. */
  readonly keys: readonly string[];
  /** Is the setting on? */
  wants(get: Snapshot["get"]): boolean;
  /** Whom to ask about for this account, at most 50 are used. [] : nobody. */
  ids(uid: number, get: Snapshot["get"]): Promise<readonly number[]>;
  /** Roblox's whole answer, after playtime is saved. What it throws never touches playtime. */
  handle(got: { answer: unknown; ids: readonly number[]; uid: number; now: number; get: Snapshot["get"] }): Promise<void>;
};
export const riders: Rider[] = [];
/** Call it at the top level of a worker.ts. */
export const rideAlong = (r: Rider): void => { riders.push(r); };
