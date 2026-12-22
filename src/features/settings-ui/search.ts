// The settings search. Every typed word must start a word of the setting. Pure.
import type { SettingDef } from "../../core/settings/types";

/** Lower case, and everything that is not a letter or a digit becomes one space. */
export const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const tokens = (q: string): string[] => { const n = norm(q); return n ? n.split(" ") : []; };
/** The words we show, and what people may type for them. */
const OLD_WORDS: readonly (readonly [RegExp, string])[] = [[/ games?\b/, " experiences"], [/ communit/, " groups"], [/ colors?\b/, " colours"], [/ favorite/, " favourites"], [/ gray/, " grey"], [/ log(ged)? (in|out)\b/, " sign signed"]];
/** Text to search in. The space in front lets a match begin at the first word. */
export const hay = (...parts: (string | undefined)[]): string => { const t = ` ${norm(parts.join(" "))}`; return t + OLD_WORDS.filter(([now]) => now.test(t)).map(([, old]) => old).join(""); };
export const haystack = (o: Partial<Pick<SettingDef, "label" | "desc" | "keywords" | "group" | "page" | "choices">>): string =>
  hay(o.label, o.desc, o.keywords, o.group, o.page, o.choices?.map((c) => c.label).join(" "));
/** An empty search finds everything. */
export const matches = (text: string, q: string): boolean => tokens(q).every((t) => text.includes(` ${t}`));

/** [from, to) in `text` to highlight, joined where they touch. */
export function highlightRanges(text: string, q: string): [number, number][] {
  const words = tokens(q).sort((a, b) => b.length - a.length), out: [number, number][] = [];
  if (!words.length) return out;
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})`, "giu"))) { // letters and digits only: nothing to escape
    const last = out.at(-1), end = m.index + m[0].length;
    if (last && m.index <= last[1]) last[1] = Math.max(last[1], end); else out.push([m.index, end]);
  }
  return out;
}

/** The first sentence, at most `cap` long, and what is left. For a setting this area has no words for. */
export function splitDesc(desc: string | undefined, cap = 150): { short: string; rest: string } {
  const all = (desc ?? "").trim(), first = all.split(/(?<=[.!?])\s+(?=[A-Z"“])/)[0] ?? "";
  if (first.length <= cap) return { short: first, rest: all.slice(first.length).trim() };
  const space = first.lastIndexOf(" ", cap - 1);
  return { short: first.slice(0, space > 40 ? space : cap).replace(/[\s,;:]+$/, "") + "…", rest: all };
}

/** Roblox's own settings tabs by the words people use for them. */
export const ROBLOX_WORDS: Readonly<Record<string, string>> = {
  info: "username display name password email phone birthday language",
  security: "2 step two factor 2fa verification passkey sessions log out",
  privacy: "blocked users chat messages visibility join",
  billing: "credit card debit",
  subscriptions: "premium membership",
  "browser-preferences": "theme dark light",
};
