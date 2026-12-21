// The one place this area takes the request layer from. The types are the signatures in docs/rewrite/CORE.md. next/src/core/net.ts is not on the
// branch yet: until it is, every question is refused, and each part then shows what it shows when Roblox does not answer. When it lands, the
// stand-ins below become:  export { ApiError, read, thumb, viewer } from "../../core/net";
import type { Ctx } from "../../core";

export type Ask = <T>(url: string, o: { parse(json: unknown): T; ttl?: number; body?: unknown; fresh?: boolean; private?: boolean; retry?: boolean }) => Promise<T>;
export const asker = (ctx: Ctx): Ask => (url, o) => read(ctx, url, o);

export class ApiError extends Error {
  constructor(readonly status: number, message = `HTTP ${status}`, readonly retryAfter = 0) { super(message); }
}
/** The status of a failed question; 0 when there was no answer at all. */
export const statusOf = (e: unknown): number => { const s = (e as { status?: unknown } | null)?.status; return typeof s === "number" ? s : 0; };

const read = <T>(_ctx: Ctx, url: string, _o: Parameters<Ask>[1] & { parse(json: unknown): T }): Promise<T> => Promise.reject(new ApiError(0, `The request layer is not on the branch yet: ${url}`));
/** The picture's address, or null. */
export const thumb = async (_ctx: Ctx, _kind: "assets", _id: number, _size?: string): Promise<string | null> => null;
export const viewer = async (): Promise<number | null> => null;
