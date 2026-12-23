// Asking Roblox to build a picture or 3D model of an avatar: POST v1/avatar/render. It changes nothing. It answers "Pending" while it builds, and
// is limited hard, so: one at a time, no repeat after "too many" until its time is over, and no more asking once nobody waits.
import { isDrawing } from "../../../core/again";
import { pollDelay, type RenderBody } from "../viewer/model.shared";
import { cleanRenderBody } from "../viewer/rendermeta";
import { isObj } from "../look/types";
import type { Life } from "../net";

export type RenderFail = "login" | "rate" | "bad" | "state" | "timeout" | "cancelled" | "error";
export type RenderResult = { url: string } | { fail: RenderFail; retryAfter?: number; /** Roblox's word, for "state". */ state?: string };
type Ask = (ctx: Life, url: string, o: { parse(raw: unknown): { state: string; url: string }; body: unknown; fresh: true; private: true; retry: false }) => Promise<{ state: string; url: string }>;
const parse = (raw: unknown) => { const r = isObj(raw) ? raw : {}; return { state: String(r.state), url: typeof r.imageUrl === "string" ? r.imageUrl : "" }; };
const hasMeta = (b: RenderBody) => b.avatarDefinition.assets.some((a) => "meta" in a);
const withoutMeta = (b: RenderBody): RenderBody => ({ ...b, avatarDefinition: { ...b.avatarDefinition, assets: b.avatarDefinition.assets.map(({ meta: _, ...a }) => a) } });

export function makeRenderer(read: Ask, now = Date.now, delay = pollDelay) {
  let chain: Promise<unknown> = Promise.resolve(), blockedUntil = 0;
  async function build(ctx: Life, body: RenderBody, stop: () => boolean): Promise<RenderResult> {
    let send = cleanRenderBody(body), plain = false;
    for (let attempt = 0; ;) {
      if (stop() || ctx.signal.aborted) return { fail: "cancelled" };
      if (now() < blockedUntil) return { fail: "rate", retryAfter: Math.ceil((blockedUntil - now()) / 1000) };
      let r: { state: string; url: string };
      try { r = await read(ctx, "https://avatar.roblox.com/v1/avatar/render", { parse, body: send, fresh: true, private: true, retry: false }); }
      catch (e) {
        const { status = 0, retryAfter } = (e ?? {}) as { status?: number; retryAfter?: number | null };
        // one wrong field in an item's extras costs the whole picture: once more without them
        if (status === 400 && !plain && hasMeta(send)) { send = withoutMeta(send); plain = true; continue; }
        if (status === 429) { const s = Math.min(retryAfter || 30, 300); blockedUntil = now() + s * 1000; return { fail: "rate", retryAfter: s }; }
        return { fail: status === 401 || status === 403 ? "login" : status === 400 ? "bad" : "error" };
      }
      if (r.state === "Completed" && r.url) return { url: r.url };
      if (!isDrawing(r.state)) return { fail: "state", state: r.state };
      const wait = delay(attempt++);
      if (wait === null) return { fail: "timeout" };
      await new Promise((go) => setTimeout(go, wait));
    }
  }
  /** Never rejects. `stop`: nobody waits any more. */
  return (ctx: Life, body: RenderBody, stop: () => boolean = () => false): Promise<RenderResult> => {
    const p = chain.then(() => build(ctx, body, stop));
    chain = p.catch(() => {});
    return p;
  };
}
