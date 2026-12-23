// Readers for Roblox's answers about a person. Unknown in, clean data out. "Can't read this" throws; "Roblox does not say" is null.
export type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj | null => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null;
export const id = (v: unknown): number | null => { const n = typeof v === "string" && /^\d{1,16}$/.test(v) ? Number(v) : v; return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null; };
/** The list under `key`. An answer without one is not "none": it throws. */
export function rows(v: unknown, key = "data"): Obj[] {
  const list = obj(v)?.[key];
  if (!Array.isArray(list)) throw new Error("Roblox sent something unexpected");
  return list.map(obj).filter((x) => x !== null);
}
/** Text for the screen: no control or direction characters. */
export const text = (v: unknown, max: number): string => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, "").trim().slice(0, max) : "";

export type Person = { id: number; name: string; displayName: string };
const standIn = (n: string) => !n || /^\[.*\]$|^unavailable$|^account deleted$/i.test(n);
/** Users answer. A row without a real name is left out: Roblox did not say who it is. */
export const parsePeople = (v: unknown): Person[] => rows(v).flatMap((r) => {
  const uid = id(r["id"]), name = text(r["name"], 40), displayName = text(r["displayName"], 60) || name;
  return uid && !standIn(name) && !standIn(displayName) ? [{ id: uid, name, displayName }] : [];
});
