// Small readers for this area: something unknown in, something certain out. "Not sent" stays apart from 0 and from "none".
export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
export const obj = (v: unknown): Obj => isObj(v) ? v : {};
export const str = (v: unknown): string => typeof v === "string" ? v : "";
/** 0 when it is no id. */
export function id(v: unknown): number {
  const written = typeof v === "number" || typeof v === "string" ? `${v}` : "", value = /^\d+$/.test(written) ? Number(written) : 0;
  return value > Number.MAX_SAFE_INTEGER ? 0 : value;
}
/** null when Roblox did not say. */
export function count(v: unknown): number | null {
  const n = typeof v === "number" ? v : str(v).trim() ? Number(v) : NaN; // Number("") would be 0
  return n >= 0 && Number.isFinite(n) ? n : null;
}
/** Only dates that begin like 2026-12-01: Date.parse alone also makes a date out of "5" or "level 3". */
export function time(v: unknown): number | null {
  const ms = /^\d{4}-\d\d-\d\d/.test(str(v)) ? Date.parse(str(v)) : NaN;
  return Number.isNaN(ms) ? null : ms;
}
export function rows(v: unknown): Obj[] {
  const { data } = obj(v), found: Obj[] = [];
  if (Array.isArray(data)) for (const row of data) if (isObj(row)) found.push(row);
  return found;
}
/** For `parse` of a request: an answer without a list is an error, never "nothing there". */
export function listed(v: unknown): unknown {
  if (!Array.isArray(obj(v)["data"])) throw new Error("No list in the answer");
  return v;
}
/** Read as text, not with URL: that would drop ":443" and turn "\" into "/". After the host only a path, a query or the end. */
export const image = (v: unknown): string | null => /^https:\/\/(?:[a-z\d-]+\.)+rbxcdn\.com(?:[/?#]|$)/i.test(str(v)) ? str(v) : null;
export function hasWords(text: string, q: string): boolean {
  const inside = text.toLowerCase();
  for (const [word] of q.toLowerCase().matchAll(/\S+/g)) if (!inside.includes(word)) return false;
  return true;
}
/** A name from Roblox's code in words: "OldRoleSetName" to "Old role name", "GroupIDs" to "Group ids". Users know "role", not "role set". */
export function words(name: string): string {
  const apart = name.replace(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z])(?=[A-Z](?!s(?![a-z]))[a-z])/g, " "); // the "s" of "IDs" begins no word
  const w = apart.replace(/[\s_-]+/g, " ").trim().toLowerCase().replace(/\brole ?set(s?)\b/g, "role$1");
  return w.charAt(0).toUpperCase() + w.slice(1);
}
