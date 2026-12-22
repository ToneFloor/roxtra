// The frame's only way to Roblox: every request goes to the worker, which compares it with its own table. Files come straight from Roblox's file servers.
import type { Ask, Told } from "../messages";
import { ask } from "../messages";
import { send } from "../../../../core/messages";

let code = "";
export const setCode = (c: string): void => { code = c; };
export const getCode = (): string => code;

const CDN = /^https:\/\/(?:(?:[a-z0-9-]+\.)*rbxcdn|contentdelivery\.roblox)\.com\//; // the second one serves newer files
const lost = (e: unknown) => new TypeError(e instanceof Error ? e.message : "No answer");
/** Like fetch(). core/netcore.ts and the 3D engine use it without knowing. */
export async function fetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input), method = (init.method ?? "GET").toUpperCase(), { signal } = init;
  signal?.throwIfAborted();
  if (CDN.test(url) || url.startsWith(chrome.runtime.getURL("")) || url.startsWith("data:") || url.startsWith("blob:")) return globalThis.fetch(url, { method, credentials: "omit", ...(signal ? { signal } : {}) });
  if (init.body !== undefined && init.body !== null && typeof init.body !== "string") throw new TypeError("Only text goes to Roblox from here");
  const q: Ask = { token: code, method, url, headers: Object.fromEntries(new Headers(init.headers)), ...(typeof init.body === "string" ? { body: init.body } : {}) };
  const told = send(ask, q).catch((e: unknown) => { throw lost(e); });
  const a: Told = await (signal ? Promise.race([told, new Promise<never>((_, no) => { signal.addEventListener("abort", () => no(signal.reason), { once: true }); })]) : told);
  return new Response([204, 205, 304].includes(a.status) ? null : a.text, { status: a.status >= 200 && a.status <= 599 ? a.status : 500, headers: a.headers });
}

/** For the engine, which does not try again itself: an item's file is worth a second and a third try, also after "too many requests". */
export async function patient(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  for (let i = 0; ; i++) {
    const r = await fetch(input, init).catch(() => null);
    if (r && r.status !== 429 && r.status < 500 || i === 2) return r ?? new Response("{}", { status: 500 });
    const wait = Number(r?.headers.get("retry-after")) || 1.5 * 2 ** i;
    if (wait > 30) return r ?? new Response("{}", { status: 500 });
    await new Promise((ok) => setTimeout(ok, wait * 1000));
  }
}
