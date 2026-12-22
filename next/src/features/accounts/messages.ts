// What our pages and scripts can say to the worker. Every login operation goes through "rx-acct", and worker/ops.ts decides who may ask for
// which one: that depends on the page, the tab, the window's secret and the operation, so it is one check in one place.
import { message, nothing } from "../../core/messages";
import type { Reply } from "./worker/ops";

const fields = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
export const acct = /* @__PURE__ */ message<Record<string, unknown>, Reply>("rx-acct", { from: () => true, input: fields });
/** The window on www.roblox.com opened (with its secret) or closed. */
export const acctWindow = /* @__PURE__ */ message<Record<string, unknown>, boolean>("rx-acct-window", { from: "roblox", input: fields, limit: [20, 500] });
/** "Manage accounts" in the window: opens our own page, nothing else. */
export const acctOpen = /* @__PURE__ */ message("rx-acct-open", { from: "frame", input: nothing, limit: [5, 1000] });
/** What the user answered to "Appear offline?" or "In Studio?", and the account the page showed. */
export type PresenceSaid = { readonly mode: "offline" | "studio"; readonly as: number; readonly yes: boolean };
export type PresenceDo = PresenceSaid["mode"] | "ask" | null;
/** What should this page do about your status? Without an answer in it, it only asks. */
export const presence = /* @__PURE__ */ message<{ said: PresenceSaid | null }, PresenceDo>("rx-presence", { from: "roblox", limit: [10, 1000], input: (v) => {
  const f = fields(v), { mode, as, yes } = fields(f?.["said"]) ?? {};
  if (!f || f["said"] === null) return f && { said: null };
  return (mode === "offline" || mode === "studio") && typeof as === "number" && typeof yes === "boolean" ? { said: { mode, as, yes } } : null;
} });
