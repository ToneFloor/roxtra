// The one place MCP touches the account switcher. `accountsForMcp()` throws while that part is not there: the call fails, nothing is sent.
import { accountsForMcp } from "../../accounts/public.shared";

export { accountsForMcp };
/** A short hash of the login: "" signed out, null unknown or being changed. No request to Roblox starts on null. */
export async function loginMark(): Promise<string | null> {
  try { return await accountsForMcp().loginMark(); } catch { return null; }
}
