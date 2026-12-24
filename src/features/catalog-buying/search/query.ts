// What the typed text asks for: which sources, which lists of this device, or a pasted id or link. Pure.
import { linkTarget } from "../../../core/links";
import { id as posInt } from "../../../core/lookups";
import { tidy } from "./text";

/** A whole safe number above 0, else null. */
export { posInt };

export type Source = "exact" | "users" | "games" | "items" | "groups" | "mygames" | "docs" | "devforum";
export type SourceSwitch = Exclude<Source, "exact">;
export type Prefix = "@" | "#" | "$" | "&" | ">" | "~" | "/" | "?";
export type IdKind = "user" | "game" | "item" | "bundle" | "group";
type Local = { pages: boolean; bookmarks: boolean; viewed: boolean; history: boolean };
export type Parsed = { /** Tidied, with its prefix. */ raw: string; text: string; prefix: Prefix | null; id: { id: number; kinds: IdKind[] } | null; username: string | null; network: Source[]; local: Local };

/** Fewest characters worth a request. */
export const MIN = 2;
/** From this many digits on a number is only an id: hardly anybody is called that. discover-chat/search/text.ts has the same border. */
const LONG = 8;
/** `ids`: what a number can be. Missing: numbers and links are plain words. */
type Route = { ask: Source[]; look: (keyof Local)[]; ids?: IdKind[] };
const PLAIN: Route = { ask: ["exact", "users", "games", "items", "groups"], look: ["pages", "bookmarks", "viewed", "history"], ids: ["user", "game", "item", "bundle", "group"] };
const ROUTES: Record<Prefix, Route> = {
  "@": { ask: ["exact", "users"], look: [], ids: ["user"] },
  "#": { ask: ["games"], look: ["bookmarks"], ids: ["game"] },
  "$": { ask: ["items"], look: ["viewed"], ids: ["item", "bundle"] },
  "&": { ask: ["groups"], look: [], ids: ["group"] },
  ">": { ask: [], look: ["pages"], ids: [] },
  "~": { ask: ["mygames"], look: [] },
  "/": { ask: ["docs"], look: [] },
  "?": { ask: ["devforum"], look: [] },
};
const isPrefix = (c: string): c is Prefix => c !== "" && Object.hasOwn(ROUTES, c);
const lists = (on: readonly (keyof Local)[]): Local => ({ pages: on.includes("pages"), bookmarks: on.includes("bookmarks"), viewed: on.includes("viewed"), history: on.includes("history") });

/** 3 to 20 letters, digits or underscores; one underscore at most, not at an end. */
export const isValidUsername = (s: string): boolean => /^(?=.{3,20}$)[a-z\d]+(?:_[a-z\d]+)?$/i.test(s);

export function parseRobloxLink(text: string): { id: number; kind: IdKind } | null {
  const link = text.trim().replace(/^(?:https?:\/\/)?/i, "https://");
  if (/\s/.test(link) || !/^https:\/\/(?:www\.)?roblox\.com\//i.test(link)) return null; // linkTarget also takes web. and create.roblox.com
  const to = linkTarget(link), kind = PLAIN.ids?.find((k) => k === to?.kind);
  return to && kind ? { id: to.id, kind } : null;
}

export function parseQuery(input: string): Parsed {
  const typed = tidy(input.normalize("NFC")), first = typed.charAt(0), prefix = isPrefix(first) ? first : null;
  const text = prefix ? typed.slice(1).trimStart() : typed, { ask, look, ids } = prefix ? ROUTES[prefix] : PLAIN;
  const link = ids ? parseRobloxLink(text) : null, number = ids?.length && text.length <= 16 && !/\D/.test(text) ? posInt(Number(text)) : null;
  /** Nothing but an id: no search. */
  const only = !!link || (!!number && !prefix && text.length >= LONG);
  const name = text.replace(/^@/, ""), username = !only && ask.includes("exact") && isValidUsername(name) ? name : null;
  return {
    raw: `${prefix ?? ""}${text}`, text, prefix, username,
    id: link ? { id: link.id, kinds: [link.kind] } : number && ids ? { id: number, kinds: [...ids] } : null,
    network: only || text.length < MIN ? [] : ask.filter((s) => s !== "exact" || username),
    // nothing typed: all pages only after ">", the other lists only without a prefix
    local: lists(only ? [] : text ? look : look.filter((l) => (l === "pages") === !!prefix)),
  };
}

/** Only a clear "off" switches a source off. The exact username belongs to the people. */
export function enabledSources(p: Parsed, on: Partial<Record<SourceSwitch, boolean>>): Source[] {
  const switches: Partial<Record<Source, boolean>> = { ...on, exact: on.users };
  return p.network.filter((source) => switches[source] !== false);
}
