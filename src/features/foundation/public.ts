// What other areas may use from foundation.
import { message } from "../../core/messages";

export type OwnPages = "playtime" | "activity" | "accounts";
type OpenPage = { page: "options"; q?: string } | { page: OwnPages };
/** Open the settings (with a search) or another page of ours, which a web page can't do itself: `send(openPage, { page: "options", q: "trade" })`. */
export const openPage = /* @__PURE__ */ message<OpenPage, void>("rx-open-page", { from: "roblox", limit: [5, 2_000], input: (v) => {
  const { page, q } = (v ?? {}) as Record<string, unknown>;
  return page === "playtime" || page === "activity" || page === "accounts" ? { page } : page === "options" ? { page, ...(typeof q === "string" && q ? { q: q.slice(0, 80) } : {}) } : null;
} });

export type Copy = { text: string; what: "ID" | "Link" } | { universeOf: number };
/** The right-click menu was used: put this on the clipboard. The page has to do it, the worker has no clipboard. */
export const copy = /* @__PURE__ */ message<Copy, void>("rx-copy", { from: "worker", input: (v) => {
  const { text, what, universeOf } = (v ?? {}) as Record<string, unknown>;
  return typeof universeOf === "number" && Number.isSafeInteger(universeOf) && universeOf > 0 ? { universeOf } : typeof text === "string" && (what === "ID" || what === "Link") ? { text, what } : null;
} });
