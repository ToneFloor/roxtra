// The one door to Roblox for this area. core/net has not landed yet: until it does, every request rejects and nobody is signed in, so nothing is
// shown and nothing is sent. Then this file becomes: export { ApiError, read, thumb, viewer, write } from "../../core/net";
import type { Ctx } from "../../core";

export class ApiError extends Error { constructor(readonly status: number, readonly retryAfter: number | null = null, readonly body: unknown = null) { super(`Roblox answered ${status}`); } }
export type ReadOptions<T> = { parse(raw: unknown): T; ttl?: number; body?: unknown; headers?: Record<string, string>; fresh?: boolean; private?: boolean; keep?: boolean; retry?: boolean };
export const read = <T>(_ctx: Ctx, _url: string, _o: ReadOptions<T>): Promise<T> => Promise.reject(new ApiError(0));
export const write = (_ctx: Ctx, _url: string, _o: { as: number; method?: string; body?: unknown }): Promise<unknown> => Promise.reject(new ApiError(401));
export const viewer = (): Promise<number | null> => Promise.resolve(null);
export const thumb = (_ctx: Ctx, _kind: string, _id: number, _size?: string): Promise<string | null> => Promise.resolve(null);
