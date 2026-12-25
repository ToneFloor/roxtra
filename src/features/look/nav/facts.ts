// What Roblox says about the signed-in account, read from its answers, and the age looks.
import { date, dateTime } from "../../../core/format";

// ── voice chat ──
/** Between the two forms of a time: as seconds this is the year 17,800, as milliseconds 1985. */
const SECONDS_BELOW = 5e11;
/** The browser reads a date into nearly any text with a number in it, so only the ISO form counts. */
const ISO = /^\d{4}-\d\d-\d\d(T[\d:.]+(Z|[+-]\d\d:?\d\d)?)?$/i;
/** The end of a suspension, in ms since 1970. null: no known end. */
export function bannedUntilMs(v: unknown): number | null {
  let ms = NaN;
  if (typeof v === "number") ms = v < SECONDS_BELOW ? v * 1000 : v;
  else if (typeof v === "string") ms = ISO.test(v.trim()) ? Date.parse(v.trim()) : NaN;
  else if (v && typeof v === "object") { const o = v as { Seconds?: unknown; seconds?: unknown }, s = o.Seconds ?? o.seconds; if (typeof s === "number" || typeof s === "string") ms = Number(s) * 1000; }
  return ms > 0 && !Number.isNaN(new Date(ms).getTime()) ? ms : null;
}
/** `endsAt` null: suspended, but Roblox gives no end that can be read. */
export type VoiceBan = { endsAt: number | null };
/** null: nothing to show. */
export function voiceBan(raw: unknown, now: number): VoiceBan | null {
  const { isBanned, bannedUntil } = Object(raw) as Record<string, unknown>, endsAt = bannedUntilMs(bannedUntil);
  const left = endsAt === null ? Infinity : endsAt - now; // no known end: not over
  return isBanned === true && left > 0 ? { endsAt } : null;
}
/** " until ...", or "" without a known end. */
const until = (show: typeof date, ban: VoiceBan, locale?: string): string => ban.endsAt === null ? "" : ` until ${show(ban.endsAt, undefined, locale)}`;
/** Short: it stands under your name in the menu, on two lines when it needs them. */
export const voiceBanText = (ban: VoiceBan, locale?: string): string => "Voice ban" + (until(date, ban, locale) || ", no end given");
export const voiceBanTitle = (ban: VoiceBan, locale?: string): string => "Your voice chat is suspended" + (until(dateTime, ban, locale) || ". Roblox gives no end date.");

/** "13+" or "<13". null: Roblox did not say, so neither do we. */
export function ageLabel(raw: unknown): string | null {
  const age = (raw as { ageBracket?: unknown } | null | undefined)?.ageBracket;
  return age === 0 ? "13+" : age === 1 ? "<13" : null;
}

/** How many friend requests or messages wait. Throws when Roblox did not say: that is not "none". */
export function waiting(raw: unknown): number { const n = (raw as { count?: unknown } | null)?.count; if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) throw new Error("No count in the answer"); return n; }

// ── the age looks: a class on Roblox's body (2026-12-21: only the kids one is in its public style sheet) ──
const LOOKS: ReadonlyMap<string, readonly [cls: string, words: string]> = new Map([
  ["normal", ["age-roblox-theme", ""]], ["kids", ["age-kids-theme", "Kids"]], ["select", ["age-select-theme", "Select"]], ["startmode", ["age-startmode-theme", "Select"]],
]);
export const AGE_CLASSES: readonly string[] = [...LOOKS.values()].map(([cls]) => cls);
export const ageClass = (theme: string): string => LOOKS.get(theme)?.[0] ?? "";
/** The words beside the logo. "": Roblox's own label. */
export function ageBadge(mode: string, words: string, theme: string): string {
  const own = mode === "text" ? [...words.replace(/\s+/g, " ").trim()].slice(0, 40).join("").trim() : "";
  return own || (LOOKS.get(theme)?.[1] ?? "");
}
