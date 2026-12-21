// The one live rate: what Roblox pays per Robux.
import { read, type Life } from "../net";
import { parseDevexInfo } from "./fiat";

/** Roblox's own DevEx rate, or null when it can't be read: then `convert` uses a default and says so. */
export const devexRate = (ctx: Life): Promise<number | null> => read(ctx, "https://economy.roblox.com/v1/developer-exchange/info", { maxAge: 600_000, retry: false, parse: parseDevexInfo }).catch(() => null);
