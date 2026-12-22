// A status is the line "s:..." in somebody's About text. Text by strangers: plain text only, one line, 128 letters.
// The format is RoValra's (GPL-3.0) src/content/core/profile/descriptionhandler.js, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Life } from "../../core/net";
import { account } from "./page.shared";
import { obj, text } from "./parse.shared";

export const STATUS_MAX = 128, ABOUT_MAX = 1000;
const LINE = /^s:.*$/m;
export const statusFrom = (about: unknown): string => text(LINE.exec(typeof about === "string" ? about : "")?.[0].slice(2), STATUS_MAX);
/** The About text with only its status line changed: in its place, or as a new last line. An empty status takes the line out. null: too long for Roblox. */
export function withStatus(about: string, status: string): string | null {
  const line = text(status, STATUS_MAX), now = LINE.exec(about);
  if (line === statusFrom(about)) return about; // not edited: one longer than we show is not cut
  let out = about;
  if (line) out = now ? about.slice(0, now.index) + `s:${line}` + about.slice(now.index + now[0].length) : `${about}${about && !about.endsWith("\n") ? "\n" : ""}s:${line}`;
  else if (now) { // with the line break before it, or after it when it was the first line
    const end = now.index + now[0].length, before = about.slice(0, now.index).replace(/\r?\n$/, "");
    out = before.length < now.index ? before + about.slice(end) : about.slice(end).replace(/^\r?\n/, "");
  }
  return out.length > ABOUT_MAX ? null : out;
}
/** Somebody's status, "" when there is none. Rejects when Roblox does not answer. */
export const readStatus = async (life: Life, uid: number): Promise<string> => statusFrom(obj(await account(life, uid))?.["description"]);
