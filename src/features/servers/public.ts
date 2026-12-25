// What other areas may use from servers, joining and playtime. Everything else in this folder is private to it.
import { message, nothing } from "../../core/messages";

// ── joining ──
import type { JoinOptions, JoinResult } from "./launch/guard";
import type { JoinTarget } from "./launch/uri";
export type { JoinOptions, JoinResult };
/** Start Roblox: `join({ kind: "public", placeId }, { press: event, notice: { kind: "auto", title, thumb } })`. Inside the press, never after
 *  an await: a server that still has to be looked up goes in as a promise. The same target twice within 2 seconds starts once, and only the newest press opens. */
export async function join(target: JoinTarget | null | PromiseLike<JoinTarget | null>, o: JoinOptions): Promise<JoinResult> {
  const started = Date.now(), file = await import("./launch/join").catch((e: unknown) => { void import("../../ui").then((m) => m.oops(e), () => {}); return null; }); // said here, once, for every caller
  return file ? file.join(target, { started, ...o }) : "none";
}
/** Worker only: a login ticket, asked for and signed by a Roblox page. null: Roblox gave none. It is a login: never log, store or show it. */
export const askTicket = /* @__PURE__ */ message<void, string | null>("rx-ticket", { from: "worker", input: nothing });
/** Filled by the play mode while one is set. For this area only. */
export const playMode: { play: ((press: JoinOptions["press"]) => Promise<JoinResult>) | null } = { play: null };
export { shownThumb } from "./launch/thumb";
export type { JoinTarget } from "./launch/uri";

// ── servers ──
export { normalizeServers, pickRandom } from "./game/model.shared";

// ── playtime ──
export { buildGrid, dayKey, dayTotals, formatDuration, mergeMonths, playtimeKeys, topGames, totalInWindow, type DayMap } from "./playtime/model";
/** Opens the Playtime page: `send(openPlaytime)` from core/messages. */
export { openPlaytime } from "./playtime/messages";
/** Worker only, at the top level of your worker.ts: put ids into the once-a-minute presence check and get its answer. */
export { rideAlong, type Rider } from "./playtime/riders";
