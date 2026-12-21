// What every part of this area uses from the core's requests, plus one sentence for the user when something fails.
import { ApiError } from "../../core/net";
export { ApiError, freshViewer, read, sleep, viewer, whoIs, write, type Life, type Outcome } from "../../core/net";

export const isAbort = (e: unknown): boolean => (e as Error | null)?.name === "AbortError";
export const statusOf = (e: unknown): number => (e instanceof ApiError ? e.status : 0);
export const sorry = (e: unknown, what: string): string => {
  const s = statusOf(e), wait = Math.ceil((e instanceof ApiError && e.retryAfter) || 0);
  return s === 401 ? "Log in to Roblox to see this." : s === 403 ? "Roblox does not let you see this." : s === 429 ? `Roblox is limiting requests. Try again in ${wait > 1 && wait < 600 ? `about ${wait} seconds` : "a minute"}.` : `Could not load ${what}.`;
};
