// Hidden experiences and the block rules (key roxtra.hiddenGames@<id>): shape, limits and every change to it. No DOM, no chrome.*.
import { number } from "../../../core/format";
import { linkTarget } from "../../../core/links";
import { isObj, num, posId, text, Unreadable } from "./clean";

export const HIDDEN_KEY = "roxtra.hiddenGames";
export const MAX_HIDDEN = 2000, MAX_KEYWORDS = 100, MAX_CREATORS = 100, MAX_KEYWORD = 40;
const MAX_NAME = 60;

/** `id` is known when the rule came from a link. Without it the exact name counts, in any case. */
export type Creator = { id: number | null; type: "User" | "Group" | null; name: string };
export type HiddenGame = { universeId: number; name: string; at: number };
export type HiddenState = { version: 1; items: Record<string, HiddenGame>; keywords: string[]; creators: Creator[] };
export type Rules = Pick<HiddenState, "keywords" | "creators">;
export type HiddenOp =
  | { type: "hide"; universeId: number; name?: string } | { type: "unhide"; universeId: number }
  | { type: "clear" } | { type: "restore"; items: readonly HiddenGame[] }
  | { type: "blockKeyword"; keyword: string } | { type: "unblockKeyword"; keyword: string }
  | { type: "blockCreator"; text: string } | { type: "unblockCreator"; key: string }
  /** Undo of "unblockCreator": with the name and id it had. */
  | { type: "blockAgain"; creator: Creator };

export const cleanKeyword = (v: unknown): string => text(v, MAX_KEYWORD).toLowerCase().replace(/\s+/g, " ");
export const creatorKey = (c: Creator): string => c.id ? `${c.type ?? "User"}:${c.id}` : `n:${c.name.toLowerCase()}`;

/** Looks like a web address: saved as a name it could never match anything. Slashes alone ("// Void //") are none: a host with a dot must follow. */
const ADDRESS = /^(?:[a-z][a-z\d+.-]*:\/\/|\/\/[^\s/]+\.[^\s/]|www\.(?!\s)|(?:[\w-]+\.)+[a-z]{2,}\/|(?:[\w-]+\.)*roblox\.com(?:[:?#]|$))/i;
/** What the user typed as a creator to block: a profile or community link, or an exact name. null: neither. */
export function readCreator(input: string): Creator | null {
  const name = input.trim().replace(/^@/, "").trim();
  const link = linkTarget(name.replace(/^(?:https?:\/\/)?(?=(?:www\.)?roblox\.com(?:[/:?#]|$))/i, "https://"));
  if (link?.kind === "user" || link?.kind === "group") return { id: link.id, type: link.kind === "user" ? "User" : "Group", name: "" };
  return link || ADDRESS.test(name) || name.length < 3 || name.length > MAX_NAME ? null : { id: null, type: null, name };
}

/** What is stored, with broken entries left out. Nothing stored is an empty list; a value that is no such list at all throws, so it is never written over. */
export function readHidden(v: unknown): HiddenState {
  const out: HiddenState = { version: 1, items: {}, keywords: [], creators: [] };
  if (v === undefined) return out;
  if (!isObj(v) || (v["items"] !== undefined && !isObj(v["items"]))) throw new Unreadable("hidden list");
  for (const e of Object.values(v["items"] ?? {})) {
    const universeId = isObj(e) ? posId(e["universeId"]) : null;
    if (universeId) out.items[universeId] = { universeId, name: text((e as HiddenGame).name, 120), at: num((e as HiddenGame).at) };
  }
  for (const k of Array.isArray(v["keywords"]) ? v["keywords"] : []) {
    const w = cleanKeyword(k);
    if (w.length >= 2 && !out.keywords.includes(w)) out.keywords.push(w);
  }
  for (const c of Array.isArray(v["creators"]) ? v["creators"] : []) {
    if (!isObj(c)) continue;
    const id = posId(c["id"]), name = text(c["name"], MAX_NAME);
    if (!id && name.length < 3) continue;
    const made: Creator = id ? { id, type: c["type"] === "Group" ? "Group" : "User", name } : { id: null, type: null, name };
    if (!out.creators.some((x) => creatorKey(x) === creatorKey(made))) out.creators.push(made);
  }
  return out;
}

const full = (what: string, max: number) => new Error(`${what} is full (${number(max)}). Remove some first.`);

/** A new state with one change. Throws with a sentence for the user when the change can't be made; then nothing may be written. */
export function changeHidden(stored: unknown, op: HiddenOp, now = Date.now()): HiddenState {
  const s = readHidden(stored);
  switch (op.type) {
    case "hide": {
      const universeId = posId(op.universeId);
      if (!universeId) throw new Error("That is not a game");
      const old = s.items[universeId];
      if (!old && Object.keys(s.items).length >= MAX_HIDDEN) throw full("The hidden list", MAX_HIDDEN);
      s.items[universeId] = { universeId, name: text(op.name, 120), at: old?.at ?? now };
      return s;
    }
    case "unhide": delete s.items[op.universeId]; return s;
    case "clear": s.items = {}; return s; // the block rules stay
    case "restore": // undo of "clear": what was hidden since stays too, so this may pass the limit
      for (const g of op.items) s.items[g.universeId] ??= g;
      return s;
    case "blockKeyword": {
      const w = cleanKeyword(op.keyword);
      if (w.length < 2) throw new Error("A keyword needs at least 2 characters");
      if (s.keywords.includes(w)) return s;
      if (s.keywords.length >= MAX_KEYWORDS) throw full("The keyword list", MAX_KEYWORDS);
      s.keywords.push(w);
      return s;
    }
    case "unblockKeyword": s.keywords = s.keywords.filter((k) => k !== cleanKeyword(op.keyword)); return s;
    case "blockCreator": case "blockAgain": {
      const c = op.type === "blockAgain" ? op.creator : readCreator(op.text);
      if (!c) throw new Error("Paste a profile or community link, or type the exact name (3 letters or more)");
      if (s.creators.some((x) => creatorKey(x) === creatorKey(c))) return s;
      if (s.creators.length >= MAX_CREATORS) throw full("The creator list", MAX_CREATORS);
      s.creators.push(c);
      return s;
    }
    case "unblockCreator": s.creators = s.creators.filter((c) => creatorKey(c) !== op.key); return s;
    default: throw new Error("Invalid hide operation");
  }
}

export type Maker = { id?: number | null; type?: string | null; name?: string | null };
/** Why a card or item is blocked, or null. Leave `maker` out while it is unknown: then only keywords count. */
export function blockedBy(r: Rules, name: string, maker?: Maker | null): { keyword: string } | { creator: Creator } | null {
  const low = name.toLowerCase(), keyword = r.keywords.find((k) => low.includes(k));
  if (keyword) return { keyword };
  if (!maker) return null;
  const who = (maker.name ?? "").trim().toLowerCase();
  const creator = r.creators.find((c) => c.id ? c.id === maker.id && (!maker.type || !c.type || maker.type === c.type) : !!who && who === c.name.toLowerCase());
  return creator ? { creator } : null;
}
