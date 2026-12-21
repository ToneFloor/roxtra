// The one door to Roblox and to our worker for this area. core/net and core messages have not landed yet: until they do every request rejects
// and nobody is signed in, so nothing is shown and nothing is sent. Then this becomes: export { ApiError, read, viewer, write } from "../../core/net";
import type { Ctx } from "../../core";

export class ApiError extends Error { constructor(readonly status: number, readonly retryAfter: number | null = null) { super(`Roblox answered ${status}`); } }
export type ReadOptions<T> = { parse(raw: unknown): T; ttl?: number; body?: unknown; headers?: Record<string, string>; fresh?: boolean; private?: boolean; keep?: boolean; retry?: boolean };
export type WriteOptions = { as: number; method?: string; body?: unknown };
export type Who = Pick<Ctx, "signal">;
export const read = <T>(_ctx: Who, _url: string, _o: ReadOptions<T>): Promise<T> => Promise.reject(new ApiError(0));
export const write = (_ctx: Who, _url: string, _o: WriteOptions): Promise<unknown> => Promise.reject(new ApiError(401));
/** `fresh`: skip every cache, for the last check before something is sent. */
export const viewer = (_o: { fresh?: boolean } = {}): Promise<number | null> => Promise.resolve(null);
export const thumb = (_ctx: Who, _kind: "asset", _id: number, _size?: number): Promise<string | null> => Promise.resolve(null);
/** A message to our worker (messages.ts). */
export const ask = (_type: "rx-rolimons" | "rx-rolimons-player", _data: unknown): Promise<unknown> => Promise.reject(new Error("The worker's messages are not on the branch yet"));

export const isAbort = (e: unknown): boolean => (e as Error | null)?.name === "AbortError";
export const statusOf = (e: unknown): number => (e instanceof ApiError ? e.status : 0);
/** One sentence for the user. */
export const sorry = (e: unknown, what: string): string => {
  const s = statusOf(e);
  return s === 401 ? "Log in to Roblox to see this." : s === 403 ? "Roblox does not let you see this." : s === 429 ? "Roblox is limiting requests. Try again in a minute." : `Could not load ${what}.`;
};
