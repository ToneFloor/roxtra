import { message, nothing } from "../../../core/messages";

/** A web page can't open an extension page itself. */
export const openPlaytime = /* @__PURE__ */ message<void>("rx-open-playtime", { from: "roblox", input: nothing as never, limit: [3, 5_000] });
