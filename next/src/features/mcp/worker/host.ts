// Each tool group is its own file, with its own copy of everything it imports. What must exist only once is handed over here: the switcher's
// lock, the payment record and the files that arrived.
import type { AccountsForMcp } from "../areas";
import type { Job, Payments } from "../areas";
import type { StagedFile } from "./files";
import type { Failure } from "./value";

export type Host = {
  /** Throws while the switcher is not there: the call fails and nothing is sent. */
  accounts(): AccountsForMcp;
  /** The payment record, and the readers of prices and purchase answers. */
  pay: Payments;
  ledger: Payments["ledger"];
  getJob(id: string): Promise<Job | null>;
  findJob(match: (j: Job) => boolean): Promise<Job | null>;
  saveJob(j: Partial<Job> & { kind: string; state: string }): Promise<Job>;
  takeFile(d: unknown): Promise<StagedFile | Failure>;
};
let now: Host | null = null;
/** The bridge gives it to every group it loads. */
export const use = (h: Host): void => { now = h; };
export function host(): Host { if (!now) throw new Error("ROXTRA is still starting. Try again."); return now; }
/** A short hash of the login: "" signed out, null unknown or being changed. No request to Roblox starts on null. */
export async function loginMark(): Promise<string | null> { try { return await host().accounts().loginMark(); } catch { return null; } }
