// Between the page script, the framed editor and the worker.
import { message } from "../../../core/messages";
import { cleanHeaders, type Method } from "./allow";
export type { Method };

export const PAGE = "avatar/page/index.html";
export const TOKEN = /^[0-9a-f]{32}$/;
export const newToken = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const token = (v: unknown): v is string => typeof v === "string" && TOKEN.test(v);
const MAX_BODY = 1 << 20;

/** Our script on /my/avatar opens the editor with this one-time code. The worker answers only a frame that knows it. */
export const opened = /* @__PURE__ */ message<{ token: string }, boolean>("rx-editor-open", { from: "roblox", limit: [6, 2_000], input: (v) => isObj(v) && token(v.token) ? { token: v.token } : null });
export const closed = /* @__PURE__ */ message<Record<string, never>, void>("rx-editor-close", { from: "roblox", limit: [6, 2_000], input: (v) => isObj(v) ? {} : null });

export type Ask = { token: string; method: string; url: string; headers: Record<string, string>; body?: string };
export type Told = { status: number; headers: Record<string, string>; text: string };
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
