import type { Ctx } from "../../../core";
import { read, viewer } from "../../../core/net";

/** One fact about the signed-in account, asked once per tab in ten minutes. It is kept for the next page as 0.8.0 did: Roblox's own scripts can
 *  ask the same question, so that copy tells them nothing new. Only when the page says whose it is; no answer is null. */
export const fact = <T>(ctx: Pick<Ctx, "signal">, url: string, parse: (raw: unknown) => T): Promise<T | null> =>
  read(ctx, url, { parse, maxAge: 600_000, retry: false, ...(viewer() ? { keep: true } : { private: true }) }).catch(() => null);
