// Every file the renderer loads. Item files: our worker says where they are, then they come from Roblox's file server without cookies. Our own
// files come from the extension. Anything else gets no answer.
import { send } from "../../../../core/messages";
import { isFileUrl, itemFile } from "../wire";

const none = (status: number) => new Response("{}", { status });
const OURS = chrome.runtime.getURL("");
/** The item id in an assetdelivery address, or 0. */
export function assetIdIn(url: string): number {
  try { const u = new URL(url); return u.hostname === "assetdelivery.roblox.com" && /^\/v[12]\/asset\/?$/.test(u.pathname) ? Number(u.searchParams.get("id")) || 0 : 0; } catch { return 0; }
}
export async function getFile(input: URL | RequestInfo, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  if ((init?.method ?? "GET") !== "GET") return none(405); // the frame never writes
  const id = assetIdIn(url);
  if (id) {
    const a = await send(itemFile, { id, format: new Headers(init?.headers).get("roblox-assetformat") ?? "" }).catch(() => ({ status: 500 }));
    return "url" in a ? Response.json({ locations: [{ location: a.url }] }) : none(a.status);
  }
  if (isFileUrl(url)) return fetch(url, { credentials: "omit", signal: AbortSignal.timeout(30_000) }).catch(() => none(500));
  return url.startsWith(OURS) || new URL(url, location.href).origin === location.origin ? fetch(url) : none(404);
}
