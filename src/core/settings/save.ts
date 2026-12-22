// Changing settings, from any page. The worker does the writing: one place, one at a time, with its own checks (write.ts).
import { message, send } from "../messages";
import type { Patch, Stored } from "./store";

export type Save = { patch: Stored; expected?: Stored };
const isObject = (v: unknown): v is Stored => !!v && typeof v === "object" && !Array.isArray(v);
export const save = /* @__PURE__ */ message<Save, void>("rx-save-settings", { from: "any", input: (v) =>
  isObject(v) && isObject(v["patch"]) && (v["expected"] === undefined || isObject(v["expected"])) ? { patch: v["patch"], ...(v["expected"] ? { expected: v["expected"] } : {}) } : null });
export const reset = /* @__PURE__ */ message<{ ids?: string[] }, void>("rx-reset-settings", { from: "any", input: (v) =>
  isObject(v) && (v["ids"] === undefined || (Array.isArray(v["ids"]) && v["ids"].every((x) => typeof x === "string"))) ? v : null });

/** Save some settings; the pages hear of it by themselves. With `expected`, nothing is saved when one of those no longer has that value (undo,
 *  import). Rejects when nothing was saved: tell the user. On roblox.com it can't change custom CSS or what acts on the account. */
export const saveSettings = (patch: Patch & Stored, expected?: Stored): Promise<void> => send(save, { patch, ...(expected ? { expected } : {}) });
/** Back to the defaults: these ids, or everything. On roblox.com the two kinds above stay. */
export const resetSettings = (ids?: string[]): Promise<void> => send(reset, ids ? { ids } : {});
