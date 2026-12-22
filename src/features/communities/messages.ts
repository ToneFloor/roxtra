// What a page of this area may ask the worker.
import { message, nothing } from "../../core/messages";

/** The profile this tab was going to when Roblox sent it to its error page: a user id, or 0. Told once, and only within 20 seconds. */
export const takeVisit = /* @__PURE__ */ message<void, number>("rx-take-profile-visit", { from: "roblox", input: nothing });
