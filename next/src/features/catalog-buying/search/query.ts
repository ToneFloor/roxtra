// What the typed text asks for. Pure.
export type Source = "exact" | "users" | "games" | "items" | "groups" | "mygames" | "docs" | "devforum";
/** `~` my experiences, `/` Creator Docs, `?` DevForum: each searches one extra source, and only when typed. */
export type Prefix = "@" | "#" | "$" | ">" | "&" | "~" | "/" | "?";
export type IdKind = "user" | "game" | "item" | "bundle" | "group";
export type Parsed = {
  raw: string; /** Without the prefix. */ text: string; prefix: Prefix | null;
  /** The whole text is one number (a pasted id) or a roblox.com link. */
  id: { id: number; kinds: IdKind[] } | null;
  /** To look up exactly. */
  username: string | null;
  /** What to ask, before the user's own switches. */
  network: Source[];
  local: { pages: boolean; bookmarks: boolean; viewed: boolean; history: boolean };
};
export const MIN = 2;
const ID_ONLY = 7; // a number this long is nobody's name: nothing is searched, only opened
const KINDS: Record<Prefix, IdKind[]> = { "@": ["user"], "#": ["game"], "$": ["item", "bundle"], "&": ["group"], ">": [], "~": [], "/": [], "?": [] };
const ASKS: Record<Prefix, Source[]> = { "@": ["exact", "users"], "#": ["games"], "$": ["items"], "&": ["groups"], ">": [], "~": ["mygames"], "/": ["docs"], "?": ["devforum"] };
const PATHS: Record<string, IdKind> = { users: "user", games: "game", catalog: "item", bundles: "bundle", communities: "group", groups: "group" };

export const posInt = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
export const isValidUsername = (s: string): boolean => /^(?!_)(?!.*_.*_)[A-Za-z0-9_]{3,20}(?<!_)$/.test(s);
export function parseRobloxLink(text: string): { id: number; kind: IdKind } | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!/^(www\.)?roblox\.com$/i.test(u.hostname) || /\s/.test(text)) return null;
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(users|games|catalog|bundles|communities|groups)\/(\d{1,16})(?:\/|$)/i.exec(u.pathname);
  const id = posInt(Number(m?.[2])), kind = PATHS[m?.[1]?.toLowerCase() ?? ""];
  return id && kind ? { id, kind } : null;
}

export function parseQuery(input: string): Parsed {
  const raw = input.normalize("NFC").replace(/\s+/g, " ").trim(), first = raw[0] ?? "";
  const prefix = first in KINDS && first ? first as Prefix : null, text = (prefix ? raw.slice(1) : raw).trim();
  const out: Parsed = { raw, text, prefix, id: null, username: null, network: [], local: { pages: prefix === ">", bookmarks: !prefix, viewed: !prefix, history: !prefix } };
  if (!text) return out; // suggestions
  const plain = prefix === "~" || prefix === "/" || prefix === "?"; // there a number or a link is just words
  const link = plain ? null : parseRobloxLink(text), number = !plain && /^\d{1,16}$/.test(text) ? posInt(Number(text)) : null;
  if (link) out.id = { id: link.id, kinds: [link.kind] };
  else if (number) out.id = { id: number, kinds: prefix ? KINDS[prefix] : ["user", "game", "item", "bundle", "group"] };
  if (link || (number && !prefix && text.length >= ID_ONLY)) { out.local = { pages: false, bookmarks: false, viewed: false, history: false }; return out; }
  const bare = text.replace(/^@/, "");
  if (isValidUsername(bare) && (prefix === "@" || !prefix)) out.username = bare;
  if (prefix === "#") out.local.bookmarks = true;
  if (prefix === "$") out.local.viewed = true;
  if (!prefix) out.local.pages = true;
  if (text.length >= MIN) out.network = (prefix ? ASKS[prefix] : ["exact", "users", "games", "items", "groups"] as Source[]).filter((s) => s !== "exact" || out.username);
  return out;
}
export type SourceSwitch = Exclude<Source, "exact">;
export const enabledSources = (p: Parsed, on: Partial<Record<SourceSwitch, boolean>>): Source[] => p.network.filter((s) => on[s === "exact" ? "users" : s] !== false);
