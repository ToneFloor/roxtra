// Roblox's answers about the account. Each throws when Roblox did not say: a row with a guess in it is worse than no row.
// Adapted from RoValra (GPL-3.0) src/content/features/settings/roblox/{firstAccount,legacyThemeSwitcher}.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
export type Theme = "Light" | "Dark";
const field = (v: unknown, k: string): unknown => v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined;
const yesNo = (v: unknown): boolean => { if (typeof v !== "boolean") throw new Error("Roblox did not say"); return v; };

/** `since`: when the first account was made, in ms, or null. */
export function firstAccount(raw: unknown): { first: boolean; since: number | null } {
  const p = field(raw, "playerInfo"), at = Number(field(p, "originalAccountCreationTimestampMs"));
  return { first: yesNo(field(p, "isOriginalUser")), since: at > 0 && Number.isFinite(at) ? at : null };
}
export const trustedCreator = (raw: unknown): boolean => yesNo(field(raw, "isActionAllowed"));
export function savedTheme(raw: unknown): Theme { const t = field(raw, "themeType"); if (t !== "Light" && t !== "Dark") throw new Error("Not a theme we know"); return t; }
