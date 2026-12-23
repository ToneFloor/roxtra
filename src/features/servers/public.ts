// What other areas may use from servers, joining and playtime. Everything else in this folder is private to it.

// ── joining ──
import type { JoinOptions, JoinResult } from "./launch/guard";
import type { JoinTarget } from "./launch/uri";
export type { JoinOptions, JoinResult };
/** Start Roblox: `join({ kind: "public", placeId }, { press: event, notice: { kind: "auto", title, thumb } })`. Inside the press, never after
 *  an await: a server that still has to be looked up goes in as a promise. The same target twice within 2 seconds starts once. */
export async function join(target: JoinTarget | null | PromiseLike<JoinTarget | null>, o: JoinOptions): Promise<JoinResult> {
  const started = Date.now(), file = await import("./launch/join").catch((e: unknown) => { void import("../../ui").then((m) => m.oops(e), () => {}); return null; }); // said here, once, for every caller
  return file ? file.join(target, { started, ...o }) : "none";
}
/** What Play does on this game's page: the user's play mode when one is set, else a normal join. For code that held the Play button's click. */
export const pressPlay = (placeId: number, o: JoinOptions): Promise<JoinResult> => playMode.play?.(o.press) ?? join({ kind: "public", placeId }, o);
/** Filled by the play mode while one is set. For this area only. */
export const playMode: { play: ((press: JoinOptions["press"]) => Promise<JoinResult>) | null } = { play: null };
export type { LaunchNotice } from "./launch/words";
export { shownThumb } from "./launch/thumb";
/** The address Roblox's own launcher builds, for the MCP worker. The ticket in it is a login credential: never log, store or return it. */
export { browserTrackerId, playerUri, TICKET_URL, ticketFrom, validTarget, type JoinTarget, type LaunchInfo } from "./launch/uri";

// ── servers ──
export { normalizeServers, pickRandom, type Srv } from "./game/model.shared";
export { NAME_MAX, normalizePs, type Ps } from "./private/parse";

// ── playtime ──
export { buildGrid, dayKey, dayTotals, formatDuration, formatHours, mergeMonths, playtimeKeys, topGames, totalInWindow, universeForPlace, type DayMap, type GameInfo } from "./playtime/model";
/** Opens the Playtime page: `send(openPlaytime)` from core/messages. */
export { openPlaytime } from "./playtime/messages";
/** Worker only, at the top level of your worker.ts: put ids into the once-a-minute presence check and get its answer. */
export { rideAlong, type Rider } from "./playtime/riders";
