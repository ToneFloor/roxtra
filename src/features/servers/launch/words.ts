// The words of the launch notice. Without the kit, so a page that only needs these does not load it.
import { hides } from "../../../core";

/** auto: Roblox picks the server. server: one the user or a quick join picked. */
export type LaunchNotice = { kind: "auto" | "server"; title?: string; thumb?: string; names?: readonly string[]; region?: string };

const clean = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/** Streamer mode hides friends' names. */
export const hideNames = (): boolean => hides("friends");

/** "auto" never claims a place or a person: Roblox has not told us. */
export function launchLine(l: LaunchNotice, hidden: boolean): string {
  if (l.kind === "auto") return "Automatic server";
  const all = (l.names ?? []).map(clean).filter(Boolean), names = hidden ? [] : all;
  const who = names.length ? `Server with ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`
    : all.length ? `Server with ${all.length > 1 ? "friends" : "a friend"}` : "Selected server";
  const region = clean(l.region);
  return region ? `${who} · ${region}` : who;
}
