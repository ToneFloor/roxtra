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
/** 1500 is "1.5K". */
export function fmtCount(n: number): string {
  if (!(n >= 0 && n < Infinity)) return "0";
  const [size, unit] = n >= 1e9 ? [1e9, "B"] as const : n >= 1e6 ? [1e6, "M"] as const : [1e3, "K"] as const;
  return n < 1e3 ? String(Math.floor(n)) : `${+(n / size).toFixed(unit === "K" && n >= 1e4 ? 0 : 1)}${unit}`;
}
export const robux = (n: number): string => `R$ ${Math.round(n).toLocaleString("en-US")}`;
export const slug = (s: string): string => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "item";
/** "3 d ago". "" when it can't be read. */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, now - Date.parse(iso)) / 1000, day = 86_400;
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  const [size, unit] = s < 3600 ? [60, "min"] as const : s < day ? [3600, "h"] as const : s < 30 * day ? [day, "d"] as const : s < 365 * day ? [30 * day, "mo"] as const : [365 * day, "y"] as const;
  return `${Math.floor(s / size)} ${unit} ago`;
}
/** Docs and forum texts are markdown with `Class.Name` references: plain words, one line. */
export function cleanSummary(s: string, max = 140): string {
  const t = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`?\b(?:Class|Enum|Datatype|Library|Global|Function|Property|Method|Event|Callback)\.([A-Za-z_][\w.]*)`?/g, "$1").replace(/[`*_]{1,2}/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}
