// What Roblox says about the signed-in account. An answer that does not say it throws: no row is better than a wrong "No".
export type Theme = "Light" | "Dark";

const part = (v: unknown, key: string): unknown => (v as Record<string, unknown> | null | undefined)?.[key];
const yesNo = (v: unknown): boolean => { if (typeof v !== "boolean") throw new Error("Roblox did not say"); return v; };

/** `since`: when their first account was made, in ms. */
export function firstAccount(raw: unknown): { first: boolean; since: number | null } {
  const info = part(raw, "playerInfo"), at = Number(part(info, "originalAccountCreationTimestampMs"));
  return { first: yesNo(part(info, "isOriginalUser")), since: Number.isFinite(at) && at > 0 ? at : null };
}
export const trustedCreator = (raw: unknown): boolean => yesNo(part(raw, "isActionAllowed"));
export function savedTheme(raw: unknown): Theme {
  const theme = part(raw, "themeType");
  if (theme !== "Light" && theme !== "Dark") throw new Error("Not a theme we know");
  return theme;
}
