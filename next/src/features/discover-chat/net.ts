// The one door to Roblox for this area. core/net has not landed yet: until it does every request rejects and nobody is signed in, so nothing is
// shown and nothing is sent. Then the first part becomes: export { ApiError, read, viewer, write } from "../../core/net";
import type { Ctx } from "../../core";

export class ApiError extends Error { constructor(readonly status: number, readonly retryAfter: number | null = null) { super(`Roblox answered ${status}`); } }
export type ReadOptions<T> = { parse(raw: unknown): T; ttl?: number; body?: unknown; headers?: Record<string, string>; fresh?: boolean; private?: boolean; keep?: boolean; retry?: boolean };
export const read = <T>(_ctx: Ctx, _url: string, _o: ReadOptions<T>): Promise<T> => Promise.reject(new ApiError(0));
export const write = (_ctx: Ctx, _url: string, _o: { as: number; method?: string; body?: unknown }): Promise<unknown> => Promise.reject(new ApiError(401));
export const viewer = (): Promise<number | null> => Promise.resolve(null);
export type ThumbKind = "headshot" | "game" | "asset" | "bundle" | "group";
/** The address of a picture, or null when Roblox has none. */
export const thumb = (_ctx: Ctx, _kind: ThumbKind, _id: number): Promise<string | null> => Promise.resolve(null);

/** After this error nobody knows whether Roblox did it: no clear "no" came back. Never send it again by yourself. */
export const mayHaveWorked = (e: unknown): boolean => !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
/** The answer or an error, for a parser that says null when it does not understand. */
export const must = <T>(v: T | null, what: string): T => { if (v === null) throw new Error(`${what}: not the expected answer`); return v; };
