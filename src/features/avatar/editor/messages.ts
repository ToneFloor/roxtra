// Between the framed editor and the worker. (What our script on the page sends is in open.ts.)
import { message } from "../../../core/messages";
import type { Method } from "./allow"; // only the type: the table of changes stays out of the first screen
import { isObj, token } from "./open";
export type { Method };

const MAX_BODY = 1 << 20;
export type Ask = { token: string; method: string; url: string; headers: Record<string, string>; body?: string };
export type Told = { status: number; headers: Record<string, string>; text: string };
/** Only headers a lookup needs. Never the token: the worker has its own. */
const HEADERS = /^(?:accept|content-type|roblox-assetformat|roblox-place-id|roblox-browser-asset-request)$/;
function cleanHeaders(h: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (h && typeof h === "object") for (const [k, v] of Object.entries(h)) if (typeof v === "string" && v.length < 300 && HEADERS.test(k.toLowerCase())) out[k.toLowerCase()] = v;
  return out;
}
/** A lookup. The worker compares the address with its table. */
export const ask = /* @__PURE__ */ message<Ask, Told>("rx-editor-ask", { from: "frame", limit: [400, 10], input: (v) => {
  if (!isObj(v) || !token(v.token) || typeof v.url !== "string" || typeof v.method !== "string" || (v.body !== undefined && (typeof v.body !== "string" || v.body.length > MAX_BODY))) return null;
  return { token: v.token, url: v.url, method: v.method, headers: cleanHeaders(v.headers), ...(typeof v.body === "string" ? { body: v.body } : {}) };
} });

export type Put = { token: string; as: number; method: Exclude<Method, "GET">; url: string; body: unknown };
export type PutResult = { state: "done"; value: unknown } | { state: "refused"; why: "cancelled" | "account" | "unchecked" | "rate" | "challenge" | "answer"; status: number; retryAfter: number | null; body?: unknown } | { state: "unknown"; status: number; body?: unknown };
/** A change to the account. Checked against the table of writes, sent once, for the account `as`. */
export const put = /* @__PURE__ */ message<Put, PutResult>("rx-editor-put", { from: "frame", limit: [12, 1_000], input: (v) => {
  if (!isObj(v) || !token(v.token) || typeof v.url !== "string" || !Number.isSafeInteger(v.as) || (v.as as number) <= 0 || !["POST", "PATCH", "DELETE"].includes(v.method as string)) return null;
  try { if ((JSON.stringify(v.body) ?? "").length > MAX_BODY) return null; } catch { return null; }
  return { token: v.token, as: v.as as number, method: v.method as Put["method"], url: v.url, body: v.body };
} });
