// Roblox's test programs: reading the list, and what to show. Rules only.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/betaprograms.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
type Obj = Readonly<Record<string, unknown>>;
export type Program = { readonly id: string; readonly name: string; readonly desc: string };
export type Row = Program & { readonly state: "joined" | "open" | "gone" };
/** Programs this account was offered before, per account. */
export const SEEN = "roxtra.betaPrograms.seen";

const obj = (v: unknown): Obj | null => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null;
const word = (v: unknown, max: number): string => typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max) : "";
const programs = (list: readonly unknown[]): Program[] => {
  const out = new Map<string, Program>();
  for (const p of list.map(obj)) { const id = word(p?.["id"], 100); if (p && id && !out.has(id)) out.set(id, { id, name: word(p["displayName"] ?? p["name"], 80) || id, desc: word(p["description"] ?? p["desc"], 300) }); }
  return [...out.values()];
};
/** Throws on anything that is not a list: "none" is only said when Roblox said so. */
export function parsePrograms(raw: unknown): Program[] { const l = obj(raw)?.["betaPrograms"]; if (!Array.isArray(l)) throw new Error("No programs in the answer"); return programs(l); }
/** The program you are in, "" for none. */
export function parseJoined(raw: unknown): string {
  const all = obj(raw), o = all?.["optIn"];
  if (!all || (o !== null && o !== undefined && !obj(o))) throw new Error("No opt-in in the answer");
  return word(obj(o)?.["programId"], 100);
}
const seen = (raw: unknown): Program[] => Array.isArray(raw) ? programs(raw) : [];
export const keepSeen = (offered: readonly Program[], old: unknown): Program[] => [...offered, ...seen(old).filter((p) => !offered.some((o) => o.id === p.id))].slice(0, 40);
/** Yours first, also when Roblox no longer offers it: you must be able to leave. */
export function betaRows(offered: readonly Program[], joined: string, old: unknown): Row[] {
  const before = seen(old).filter((p) => !offered.some((o) => o.id === p.id)), all = [...offered, ...before];
  const mine = joined ? all.find((p) => p.id === joined) ?? { id: joined, name: "Your current program", desc: "No longer offered" } : null;
  return [...(mine ? [{ ...mine, state: "joined" as const }] : []), ...offered.filter((p) => p !== mine).map((p) => ({ ...p, state: "open" as const })), ...before.filter((p) => p !== mine).map((p) => ({ ...p, state: "gone" as const }))];
}
