// The one live rate: what Roblox pays per Robux.
import { read, type Life } from "../net";
import { parseDevexInfo } from "./fiat";

const KEEP = 600_000;
let failedAt = -Infinity;
/** Roblox's own DevEx rate, or null when it can't be read: then `convert` uses a default and says so. Every hover on a price asks for it,
 *  so a refusal (signed out) is remembered as long as an answer is. */
export async function devexRate(ctx: Life): Promise<number | null> {
  if (performance.now() - failedAt < KEEP) return null;
  try { return await read(ctx, "https://economy.roblox.com/v1/developer-exchange/info", { maxAge: KEEP, retry: false, parse: parseDevexInfo }); }
  catch { if (!ctx.signal.aborted) failedAt = performance.now(); return null; }
}
