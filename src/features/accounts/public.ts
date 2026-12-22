// The one file other areas may import from accounts. Nothing runs on import.

// ── the gear menu at the top of every Roblox page ──
// The three items are drawn here, from their settings. "settings" and "creator" are links to /my/account that work by themselves.
// Offer a way to open yours in place, from a feature that runs on that page: `ctx.undo(onGear("creator", () => openDashboard()))`.
// It is called for a real press only. Return false to let the link load instead.
// The third item, "Layout", calls openLayout from look's public file.
export type GearItem = "settings" | "creator";
const openers = new Map<GearItem, () => void | boolean>();
export function onGear(item: GearItem, open: () => void | boolean): () => void {
  openers.set(item, open);
  return () => { if (openers.get(item) === open) openers.delete(item); };
}
export const gearOpener = (item: GearItem): (() => void | boolean) | undefined => openers.get(item);

// ── saved accounts, for the MCP part of the worker. Never usable from a page ──
export type Who = { userId: number; name: string; displayName: string };
export type SavedAccount = Who & { id: string; avatar: string; label: string; color: string; added: number; unverified?: boolean; hasSession: true };
export type AccountPick = { id?: string; userId?: number; name?: string };
/** Errors have `code` and a sentence for the user; `code: "off"` while the switcher is turned off, `"locked"` while the vault is. */
export type AccountsForMcp = {
  /** `run` alone: nothing else of ours touches the login meanwhile. Never call another method marked (alone) inside it: it would wait for itself. */
  alone<T>(run: () => Promise<T>): Promise<T>;
  /** `run` side by side with other readers, never during a switch. */
  together<T>(run: () => Promise<T>): Promise<T>;
  /** Reads stored ids only. */
  savedUserIds(): Promise<number[]>;
  /** The account a switch would pick: id, then userId, then name or label. */
  resolve(pick: AccountPick): Promise<(Who & { id: string; label: string; unverified?: boolean }) | null>;
  /** (alone) */
  list(o?: { check?: boolean }): Promise<{ enabled: boolean; accounts: SavedAccount[]; locked: boolean; unlocked: boolean; signedIn: boolean; current: Who | null; pendingRecovery: boolean; max: number; checkError?: string }>;
  /** (alone) */
  unlock(passphrase: string): Promise<{ unlocked: true }>;
  /** (alone) */
  switchTo(o: AccountPick & { force?: boolean; reloadTabs?: boolean }): Promise<Who & { id: string; reloaded: number; warning?: string }>;
  /** (alone) */
  saveCurrent(): Promise<{ action: "added" | "updated"; account: SavedAccount }>;
  /** The same, for code that already runs in `alone`. */
  saveCurrentQueued(): Promise<{ action: "added" | "updated"; account: SavedAccount }>;
  /** (alone) Logins are left out only with `includeCookies: false`; that also works while locked. */
  exportAll(o?: { includeCookies?: boolean }): Promise<{ count: number; accounts: object[] }>;
  /** (alone) "status" changes nothing. */
  recovery(action: "status" | "restore" | "discard"): Promise<object>;
  /** A short hash of the login right now: "" signed out, null unknown or being swapped. */
  loginMark(): Promise<string | null>;
};
// On the worker's own global, which no page can reach: a part of the worker that loads on demand has its own copy of this file.
const here = globalThis as { __rxAccounts?: AccountsForMcp };
/** For accounts' own worker part. */
export const provideAccounts = (a: AccountsForMcp): void => { here.__rxAccounts = a; };
/** Worker only. What it returns loads the rest when a method is called. */
export function accountsForMcp(): AccountsForMcp {
  if (!here.__rxAccounts) throw new Error("Saved accounts are not available here.");
  return here.__rxAccounts;
}
