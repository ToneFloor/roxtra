// What other areas may use from servers, joining and playtime. Everything else in this folder is private to it.

// ── joining ──
/** Start Roblox: `join({ kind: "public", placeId }, { press: event, notice: { kind: "auto", title, thumb } })`. Inside the press, never after an await. */
export { join, type JoinOptions, type JoinResult } from "./launch/join";
export { shownThumb, hideNames, type LaunchNotice } from "./launch/notice";
/** The address Roblox's own launcher builds, for the MCP worker. The ticket in it is a login credential: never log, store or return it. */
export { browserTrackerId, playerUri, TICKET_URL, ticketFrom, validTarget, type JoinTarget, type LaunchInfo } from "./launch/uri";

// ── servers ──
export { normalizeServers, pickRandom, type Srv } from "./game/model";
export { NAME_MAX, normalizePs, type Ps } from "./private/parse";

// ── playtime ──
export { addDays, dayKey, dayTotals, formatDuration, formatHours, mergeMonths, playtimeKeys, topGames, totalInWindow, universeForPlace, type DayMap, type GameInfo } from "./playtime/model";
