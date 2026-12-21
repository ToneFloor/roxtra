// What this area's pages may ask the worker.
import { message } from "../../core/messages";
import { type DevforumReply, queryOk } from "./search/devforum";

/** DevForum topics for a text of 2 to 100 characters. Rejects with a sentence for the user. */
export const searchDevforum = /* @__PURE__ */ message<string, DevforumReply>("rx-devforum-search", { from: "any", input: (v) => queryOk(v) ? v.trim() : null, limit: [6, 1_500] });
