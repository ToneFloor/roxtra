// Matching names: the same scores as Power Search. No DOM, no network.
/** Lower case, accents gone: "Café" is "cafe". */
export const fold = (s: string): string => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** 100 the same, 85 starts with it, 65/60 a word starts with it, 40/30 somewhere inside, 0 not at all. */
export function matchScore(query: string, name: string): number {
  const flat = (s: string) => fold(s).replace(/\s+/g, " ").trim(), q = flat(query), c = flat(name);
  if (!q || !c) return 0;
  if (c === q) return 100;
  if (c.startsWith(q)) return 85;
  const words = c.split(/[^a-z0-9]+/).filter(Boolean), parts = q.split(" ");
  if (parts.every((p) => words.some((w) => w.startsWith(p)))) return parts.length === 1 ? 65 : 60;
  if (c.includes(q)) return 40;
  return parts.length > 1 && parts.every((p) => c.includes(p)) ? 30 : 0;
}
export const isUsername = (s: string): boolean => /^(?!_)(?!.*_.*_)[A-Za-z0-9_]{3,20}(?<!_)$/.test(s);

/** What the typed text asks for. A long number or a roblox.com link is left to Roblox's own search. */
export function readQuery(input: string): { text: string; username: string | null; ask: boolean } {
  const raw = input.normalize("NFC").replace(/\s+/g, " ").trim(), prefix = /^[@#$&]/.test(raw), text = (prefix ? raw.slice(1) : raw).trim(), bare = text.replace(/^@/, "");
  const pasted = /^\d{7,16}$/.test(text) || /^(?:https?:\/\/)?(?:www\.)?roblox\.com\/\S*\d/i.test(text);
  return { text, username: !pasted && (!prefix || raw[0] === "@") && isUsername(bare) ? bare : null, ask: !pasted && text.length >= 2 };
}
/** 1500 is "1.5K". */
export function count(n: number): string {
  const [size, unit] = n >= 1e9 ? [1e9, "B"] as const : n >= 1e6 ? [1e6, "M"] as const : [1e3, "K"] as const;
  return !(n >= 0 && n < Infinity) ? "0" : n < 1e3 ? String(Math.floor(n)) : `${+(n / size).toFixed(unit === "K" && n >= 1e4 ? 0 : 1)}${unit}`;
}
export const slug = (s: string): string => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "item";
