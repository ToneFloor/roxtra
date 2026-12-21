// The one place MCP touches the account switcher. Until the accounts area publishes its worker exports these answer "not available":
// no login mark means no request to Roblox can start (call.ts), so nothing runs unguarded meanwhile.
import type { Obj } from "./value";

type Pick = { id?: string; userId?: number; name?: string };
export type McpAccounts = {
  savedUserIds(): Promise<number[]>;
  /** Which saved account a switch would take. Reads only. */
  resolve(pick: Pick): Promise<unknown>;
  list(o?: { check?: boolean }): Promise<unknown>;
  unlock(passphrase: string): Promise<unknown>;
  switchTo(o: Pick & { force?: boolean; reloadTabs?: boolean }): Promise<unknown>;
  saveCurrent(): Promise<unknown>;
  /** The same from inside `serialAccountOp`: queueing again would wait for itself. */
  saveCurrentQueued(): Promise<Obj>;
  exportAll(o?: { includeCookies?: boolean }): Promise<unknown>;
  recovery(action: "status" | "restore" | "discard"): Promise<unknown>;
};
const missing = (): never => { throw new Error("The account switcher is not available."); };
export const mcpAccounts: McpAccounts = { savedUserIds: missing, resolve: missing, list: missing, unlock: missing, switchTo: missing, saveCurrent: missing, saveCurrentQueued: missing, exportAll: missing, recovery: missing };
/** One account operation at a time, in the switcher's own queue. */
export let serialAccountOp = <T>(run: () => Promise<T>): Promise<T> => run();
/** A short hash of the login: "" signed out, null unknown or being changed. */
export let loginMark = async (): Promise<string | null> => null;
export function useAccounts(a: { accounts: McpAccounts; serial: typeof serialAccountOp; mark: typeof loginMark }): void {
  Object.assign(mcpAccounts, a.accounts); serialAccountOp = a.serial; loginMark = a.mark;
}
