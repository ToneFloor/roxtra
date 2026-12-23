// What our pages ask the worker: Rolimons' table and one player's value. Only the worker may reach rolimons.com.
import { message } from "../../core/messages";
import type { RolimonsPlayer } from "./rolimons/table";
import type { RolAnswer } from "./rolimons/serve";

/** At most 400 asset ids. `wait`: the page has values, so a newer table is looked for first. */
export const askItems = /* @__PURE__ */ message<{ ids: number[]; wait: boolean }, RolAnswer>("rx-rolimons", { from: "roblox", limit: [20, 1_000],
  input: (v) => { const { ids, wait } = (v ?? {}) as { ids?: unknown; wait?: unknown }; return Array.isArray(ids) && ids.length <= 400 && ids.every((n) => Number.isSafeInteger(n) && n > 0) ? { ids, wait: wait === true } : null; } });
export const askPlayer = /* @__PURE__ */ message<{ userId: number }, RolimonsPlayer | null>("rx-rolimons-player", { from: "roblox", limit: [20, 1_000],
  input: (v) => { const userId = (v as { userId?: unknown } | null)?.userId; return typeof userId === "number" && Number.isSafeInteger(userId) && userId > 0 ? { userId } : null; } });
