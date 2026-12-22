// What this area's pages ask the worker.
import { mayAsk, message } from "../../core/messages";
import { isOpenableCatalogUrl, OPEN_ALL_MAX } from "./look/text";
/** Open item pages in new tabs. Anything that is not an item page refuses the whole list. */
export const openItems = /* @__PURE__ */ message<string[], void>("rx-open-tabs", { from: "roblox", limit: [3, 5_000],
  input: (v) => Array.isArray(v) && v.length > 0 && v.length <= OPEN_ALL_MAX && v.every(isOpenableCatalogUrl) ? v : null });

/** From our script on roblox.com, and from the full editor's frame inside it. */
const editors = (s: chrome.runtime.MessageSender): boolean => mayAsk("roblox", s) || mayAsk("frame", s);
const isId = (v: unknown): v is string => typeof v === "string" && /^[\da-f-]{36}$/.test(v), rec = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
/** "May I change the avatar of `uid` now?" Answered when it is our turn (true), or after ten seconds of waiting (false). */
export const takeTurn = /* @__PURE__ */ message<{ uid: number; id: string }, boolean>("rx-avatar-turn", { from: editors, limit: [20, 500],
  input: (v) => { const { uid, id } = rec(v); return Number.isSafeInteger(uid) && (uid as number) > 0 && isId(id) ? { uid: uid as number, id } : null; } });
/** `on`: still busy. Otherwise the turn is over. */
export const holdTurn = /* @__PURE__ */ message<{ id: string; on: boolean }, void>("rx-avatar-turn-hold", { from: editors, limit: [40, 250],
  input: (v) => { const { id, on } = rec(v); return isId(id) && typeof on === "boolean" ? { id, on } : null; } });
