// Roblox's message texts are HTML-like (<br>, entities). They only ever become plain text.
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Plain text with its line breaks. Tags never survive. */
export function plainText(v: unknown): string {
  return String(v ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (all, e: string) => {
      const k = e.toLowerCase(), code = k.startsWith("#x") ? parseInt(k.slice(2), 16) : k.startsWith("#") ? Number(k.slice(1)) : 0;
      return NAMED[k] ?? (code > 0 && code < 0x110000 ? String.fromCodePoint(code) : all);
    })
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
/** One line of at most `max` characters. */
export function oneLine(v: unknown, max: number): string {
  const s = plainText(v).replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}
