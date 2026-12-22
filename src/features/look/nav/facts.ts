// Two facts about the signed-in account, read from Roblox's answers. Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's
// permission; not covered by ROXTRA's GPL grant. src/main-1.js:108765-108873 (voice), 97667-97696 (age bracket).

/** `bannedUntil` comes as seconds, milliseconds, a date text or { Seconds }. null: no known end. */
export function bannedUntilMs(v: unknown): number | null {
  if (typeof v === "string") { const t = Date.parse(v); return Number.isNaN(t) ? null : t; }
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? (v < 1e12 ? v * 1000 : v) : null;
  if (!v || typeof v !== "object") return null;
  const o = v as { Seconds?: unknown; seconds?: unknown }, s = Number(o.Seconds ?? o.seconds);
  return Number.isFinite(s) && s > 0 ? s * 1000 : null;
}
export type VoiceBan = { endsAt: number | null };
/** Only a real `true` counts. null: not banned, or it has ended. */
export function voiceBan(raw: unknown, now: number): VoiceBan | null {
  const r = raw as { isBanned?: unknown; bannedUntil?: unknown } | null;
  if (!r || typeof r !== "object" || r.isBanned !== true) return null;
  const endsAt = bannedUntilMs(r.bannedUntil);
  return endsAt !== null && endsAt <= now ? null : { endsAt };
}
export function voiceBanText({ endsAt }: VoiceBan, now: number, locale?: string): string {
  if (endsAt === null) return "Voice banned";
  const end = new Date(endsAt), thisYear = end.getFullYear() === new Date(now).getFullYear();
  return `Voice banned until ${end.toLocaleDateString(locale, { month: "short", day: "numeric", ...(thisYear ? {} : { year: "numeric" }) })}`;
}
export const voiceBanTitle = ({ endsAt }: VoiceBan, locale?: string): string => endsAt === null ? "Voice chat is suspended. Roblox has not said when it ends."
  : `Voice chat is suspended. Ends ${new Date(endsAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}.`;

/** 0 is "13+", 1 is "<13". Anything else: say nothing. */
export function ageLabel(raw: unknown): string | null {
  const b = (raw as { ageBracket?: unknown } | null)?.ageBracket;
  return b === 0 ? "13+" : b === 1 ? "<13" : null;
}

/** How many friend requests or messages wait. Throws when Roblox did not say: that is not "none". */
export function waiting(raw: unknown): number { const n = (raw as { count?: unknown } | null)?.count; if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) throw new Error("No count in the answer"); return n; }

// Roblox's body classes for its age looks. Kids is in its public stylesheet (2026-12-21); the other three are RoValra's, not seen there
const LOOK: Readonly<Record<string, string>> = { normal: "age-roblox-theme", kids: "age-kids-theme", select: "age-select-theme", startmode: "age-startmode-theme" };
export const AGE_CLASSES: readonly string[] = Object.values(LOOK);
export const ageClass = (theme: string): string => Object.hasOwn(LOOK, theme) ? LOOK[theme]! : "";
/** The label beside the logo: your words, else the name of the look you chose, else "" for Roblox's own. */
export const ageBadge = (mode: string, words: string, theme: string): string =>
  (mode === "text" ? words.replace(/\s+/g, " ").trim().slice(0, 30) : "") || (theme === "kids" ? "Kids" : theme === "select" || theme === "startmode" ? "Select" : "");
