// What this area's pages ask the worker.
import { message } from "../../core/messages";
import { isOpenableCatalogUrl, OPEN_ALL_MAX } from "./look/text";
/** Open item pages in new tabs. Anything that is not an item page refuses the whole list. */
export const openItems = /* @__PURE__ */ message<string[], void>("rx-open-tabs", { from: "roblox", limit: [3, 5_000],
  input: (v) => Array.isArray(v) && v.length > 0 && v.length <= OPEN_ALL_MAX && v.every(isOpenableCatalogUrl) ? v : null });
