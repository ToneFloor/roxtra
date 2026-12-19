// One render call for every ROXTRA picture or model Roblox builds from an avatar definition: POST avatar.roblox.com/v1/avatar/render,
// polled while Pending. Used by the 3D viewer (item try-on, profiles, Avatar Studio) and the "outfits with deleted items" pictures.
// Read only: the render route never changes the account. Needs the viewer's session (401/403 logged out).
// Robustness (the outfit-repair picture never appeared live, 2026-12-18):
//  - per-asset meta is rebuilt per asset type before sending (renderMeta.ts, RoGold's avatarRender rules): raw v2/v3 meta is never sent;
//  - a 400 answer for a definition that carries per-asset meta is retried ONCE with no meta at all (a wrong meta then costs the picture
//    its layer order / refinement, not the picture);
//  - Pending is polled up to 10 times with a growing gap (about 25 s in all); a new definition can take longer than the old 12 s.
//  - every failure says why (`fail` + status/state), so callers can show or record it.
import { ApiError, rbx } from "./api";
import { pollDelay, type RenderBody } from "./avatar3d";
import { cleanRenderBody } from "./renderMeta";

export const RENDER_URL = "https://avatar.roblox.com/v1/avatar/render";
export type RenderFail = "login" | "rate" | "bad" | "state" | "timeout" | "cancelled" | "error";
export type RenderResult = { url: string } | { fail: RenderFail; status?: number; retryAfter?: number; state?: string };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const hasMeta = (b: RenderBody) => b.avatarDefinition.assets.some((a) => "meta" in a);
export const withoutMeta = (b: RenderBody): RenderBody =>
  ({ ...b, avatarDefinition: { ...b.avatarDefinition, assets: b.avatarDefinition.assets.map(({ meta: _m, ...a }) => a) } });

/** Ask Roblox to build this definition; resolves with the finished imageUrl or a reason. Never rejects. `stop()` ends the polling early. */
export async function renderAvatar(body: RenderBody, stop: () => boolean = () => false, delay = pollDelay): Promise<RenderResult> {
  let send = cleanRenderBody(body), stripped = false; // per-asset meta: only what the route takes (RoGold's rules)
  for (let attempt = 0; ;) {
    if (stop()) return { fail: "cancelled" };
    let r: { state?: unknown; imageUrl?: unknown } | null;
    try {
      r = await rbx<{ state?: unknown; imageUrl?: unknown }>(RENDER_URL, { method: "POST", body: send, ttl: 0, retry429: false });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 400 && !stripped && hasMeta(send)) { send = withoutMeta(send); stripped = true; continue; }
      if (status === 401 || status === 403) return { fail: "login", status };
      if (status === 429) return { fail: "rate", status, retryAfter: (e as ApiError).retryAfter || 30 };
      return { fail: status === 400 ? "bad" : "error", status };
    }
    if (r?.state === "Completed" && typeof r.imageUrl === "string" && r.imageUrl) return { url: r.imageUrl };
    if (r?.state !== "Pending") return { fail: "state", state: String(r?.state) };
    const wait = delay(attempt++);
    if (wait == null) return { fail: "timeout" };
    await sleep(wait);
  }
}
/** Short reason text for a failed render (card tooltips, data attributes). */
export const failWhy = (r: Exclude<RenderResult, { url: string }>): string =>
  r.fail + (r.status ? ` ${r.status}` : "") + (r.state ? ` ${r.state}` : "");
