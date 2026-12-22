import type { Ctx } from "../../../core";
import { ApiError, read, sleep, viewer } from "../../../core/net";

/** One fact about the signed-in account, asked once per tab in ten minutes, or `maxAge`. It is kept for the next page as 0.8.0 did: Roblox's own scripts can
 *  ask the same question, so that copy tells them nothing new. Only when the page says whose it is; a failed read is asked again after 15 s and 60 s, then it is null. */
export async function fact<T>(ctx: Pick<Ctx, "signal">, url: string, parse: (raw: unknown) => T, maxAge = 600_000): Promise<T | null> {
  for (const ms of [15_000, 60_000, 0]) {
    try { return await read(ctx, url, { parse, maxAge, retry: false, ...(viewer() ? { keep: true } : { private: true }) }); }
    catch (e) { if (!ms || ctx.signal.aborted || (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429)) return null; }
    await sleep(ctx, ms).catch(() => {});
  }
  return null;
}
