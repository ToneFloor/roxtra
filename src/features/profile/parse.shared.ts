// Small readers for Roblox's answers about people. Every profile page loads this at its start: keep it tiny.
import { noRealName } from "./person";

export type Obj = Record<string, unknown>;
export type Person = { id: number; name: string; displayName: string };

export const obj = (v: unknown): Obj | null => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Obj : null;
/** A Roblox id, as a number or as digits. Null when it is none, or too large to be exact. */
export const id = (v: unknown): number | null => typeof v === "string" ? (/\D/.test(v) ? null : id(Number(v)))
  : typeof v === "number" && v > 0 && v <= Number.MAX_SAFE_INTEGER && v % 1 === 0 ? v : null;
/** The objects in the list under `key`. Throws without a list: a broken answer is not "none". */
export function rows(v: unknown, key = "data"): Obj[] {
  const list = obj(v)?.[key];
  if (!Array.isArray(list)) throw new Error("Roblox's answer was not as expected.");
  return list.map(obj).filter((r) => r !== null);
}

// Control characters, line breaks, zero-width ones and direction marks. Not what makes a sign look as it does: variation selectors (a red heart, not a black
// one), and the tags that make a black flag England's ($1).
const UNSEEN = /(\u{1f3f4}[\u{e0020}-\u{e007e}]+\u{e007f})|(?!\p{Variation_Selector})[\p{Cc}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;
const LOOSE = /(^|\s)\p{Variation_Selector}+/gu; // without a sign before them: a name of these alone would look empty
const cut = (s: string, max: number): string => s.length > max ? s.slice(0, new Intl.Segmenter().segment(s).containing(max)?.index) : s; // never half an emoji
/** Text that can't turn or hide the words around it. "" for anything but text. */
export const text = (v: unknown, max: number): string => typeof v !== "string" ? ""
  : cut(v.replace(UNSEEN, "$1").replace(LOOSE, "$1").trim(), max).trimEnd();

const NAME_MAX = 40; // Roblox allows 20 characters, and an emoji counts double here
/** The people Roblox really named. Who is banned or missing is left out: ask again, or use your own words. */
export const parsePeople = (v: unknown): Person[] => rows(v).flatMap((r) => {
  const who = id(r["id"]), name = text(r["name"], NAME_MAX), displayName = text(r["displayName"], NAME_MAX) || name;
  return who && !noRealName(name) && !noRealName(displayName) ? [{ id: who, name, displayName }] : [];
});
