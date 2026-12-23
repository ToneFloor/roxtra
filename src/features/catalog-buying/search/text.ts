// Matching and words for Power Search. Pure.
/** Lower case, accents gone: "Café" is "cafe". */
export const fold = (s: string): string => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** 100 the same, 85 starts with it, 65 and 60 words start with it, 40 and 30 inside, 15 its letters in this order (`fuzzy`), 0 no match. */
export function matchScore(query: string, candidate: string, fuzzy = false): number {
  const q = fold(query).trim().replace(/\s+/g, " "), c = fold(candidate).trim().replace(/\s+/g, " ");
  if (!q || !c) return 0;
  if (c === q) return 100;
  if (c.startsWith(q)) return 85;
  const words = c.split(/[^a-z0-9]+/).filter(Boolean), parts = q.split(" "), many = parts.length > 1;
  if (parts.every((p) => words.some((w) => w.startsWith(p)))) return many ? 60 : 65;
  if (c.includes(q)) return 40;
  if (many) return parts.every((p) => c.includes(p)) ? 30 : 0;
  if (fuzzy && q.length >= 3 && c.length <= 40) { let i = 0; for (const ch of c) if (ch === q[i] && ++i === q.length) return 15; }
  return 0;
}
export const slug = (s: string): string => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "item";
/** Docs and forum texts are markdown with `Class.Name` references: plain words, one line. */
export function cleanSummary(s: string, max = 140): string {
  const t = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`?\b(?:Class|Enum|Datatype|Library|Global|Function|Property|Method|Event|Callback)\.([A-Za-z_][\w.]*)`?/g, "$1").replace(/[`*_]{1,2}/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}
