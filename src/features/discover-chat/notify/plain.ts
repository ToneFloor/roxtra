// Turns the HTML-like texts of Roblox's messages into one line of plain text. Shown as text only, never as HTML.
const ENTITIES = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"], ["nbsp", " "]]);
const char = (code: number): string | null => (code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : null);

/** At most `max` characters, the ellipsis included. */
export function oneLine(v: unknown, max: number): string {
  if (typeof v !== "string" || max < 1) return "";
  const s = v
    .replace(/<\/?(?:br|p|div)\b[^<>]*>/gi, " ")
    .replace(/<[a-z/!][^<>]*>/gi, "") // "I <3 you" is no tag
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (raw: string, dec?: string, hex?: string, name?: string) =>
      (name ? ENTITIES.get(name.toLowerCase()) : char(dec ? parseInt(dec, 10) : parseInt(hex!, 16))) ?? raw)
    .replace(/[\s\p{Cc}]+/gu, " ").trim();
  if (s.length <= max) return s;
  // cut where the character that would not fit any more begins, so an emoji stays whole or goes
  return s.slice(0, new Intl.Segmenter().segment(s).containing(max - 1)?.index).trimEnd() + "…";
}
