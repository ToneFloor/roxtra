// The words of the launch notice. Without the kit, so a page that only needs these does not load it.
import { setting } from "../../../core";
import { hides } from "../../look/public.shared";

/** auto: Roblox picks the server. server: one the user or a quick join picked. friend: Queue to join. */
export type LaunchNotice = { kind: "auto" | "server" | "friend"; title?: string; thumb?: string; names?: readonly string[]; region?: string };

const clean = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/** Streamer mode hides friends' names. Settings that can't be read hide them too. */
export const namesHidden = (s: Readonly<Record<string, unknown>>): boolean => hides(((id: string) => s[id]) as never, "friends");
export const hideNames = (): boolean => hides(setting, "friends");

/** "auto" never claims a place or a person: Roblox has not told us. */
export function launchLine(l: LaunchNotice, hidden: boolean): string {
  if (l.kind === "auto") return "Automatic server";
  const all = (l.names ?? []).map(clean).filter(Boolean), names = hidden ? [] : all;
  const who = l.kind === "friend" ? `Joining ${names[0] ?? "your friend"}`
    : names.length ? `Server with ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`
    : all.length ? `Server with ${all.length > 1 ? "friends" : "a friend"}` : "Selected server";
  const region = clean(l.region);
  return region ? `${who} · ${region}` : who;
}
