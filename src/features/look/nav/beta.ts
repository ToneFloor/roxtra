// Roblox's test programs: what it offers, which one you are in, and earlier ones that are gone. Rules only. "None" is said only when Roblox said so.
export type Program = { readonly id: string; readonly name: string; readonly desc: string };
export type Row = Program & { readonly state: "joined" | "open" | "gone" };
/** Kept per account: programs seen before. */
export const SEEN = "roxtra.betaPrograms.seen";
const MAX_SEEN = 40;

type Obj = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
/** Strangers' text on one line. */
const tidy = (v: unknown, max: number): string => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
const idOf = (v: unknown) => tidy(v, 100);
/** Reads Roblox's rows and our own stored ones alike. */
function programs(list: unknown): Program[] {
  const out = new Map<string, Program>();
  for (const p of Array.isArray(list) ? list : []) {
    const id = isObj(p) ? idOf(p["id"]) : "";
    if (id && !out.has(id)) out.set(id, { id, name: tidy(p["displayName"], 80) || tidy(p["name"], 80) || id.slice(0, 80), desc: tidy(p["description"] ?? p["desc"], 300) });
  }
  return [...out.values()];
}

export function parsePrograms(raw: unknown): Program[] {
  if (!isObj(raw) || !Array.isArray(raw["betaPrograms"])) throw new Error("No list of programs in the answer");
  return programs(raw["betaPrograms"]);
}
/** The id of the program you are in, "" for none. */
export function parseJoined(raw: unknown): string {
  const mine = isObj(raw) ? raw["optIn"] ?? null : undefined;
  if (mine === null) return "";
  if (!isObj(mine)) throw new Error("Roblox did not say which program");
  return idOf(mine["programId"]);
}
/** Offered now first, then the older ones. */
export const keepSeen = (offered: readonly Program[], old: unknown): Program[] => programs([...offered, ...programs(old)]).slice(0, MAX_SEEN);

export function betaRows(offered: readonly Program[], joined: string, old: unknown): Row[] {
  const all = programs([...offered, ...programs(old)]), open = new Set(offered.map((p) => p.id));
  // yours is always there, or you could not leave it
  const mine = joined ? [{ ...(all.find((p) => p.id === joined) ?? { id: joined, name: "Your current program", desc: "No longer offered" }), state: "joined" as const }] : [];
  return [...mine, ...all.filter((p) => p.id !== joined).map((p) => ({ ...p, state: open.has(p.id) ? "open" as const : "gone" as const }))];
}
