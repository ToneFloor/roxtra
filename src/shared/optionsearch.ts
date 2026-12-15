// Pure helpers for the options page: search matching, highlight ranges, row order and nesting, import cleaning.
// No DOM and no chrome.*, so test/unit/optionsearch.test.mjs can run them directly.
import type { Opt, Settings } from "./settings";

/** Lower-case, every run of non-letters/digits becomes one space. */
export const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const tokens = (q: string): string[] => (norm(q) ? norm(q).split(" ") : []);

/** Everything a search looks at for one option, normalised once. A leading space lets us match word starts. */
export function haystack(o: Opt): string {
  return " " + norm([o.label, o.desc ?? "", o.keywords ?? "", o.group, o.page ?? ""].join(" "));
}

/** Every token must start a word somewhere in the option's text ("hov prev" finds "Hover preview"). Empty query matches everything. */
export function matches(hay: string, q: string): boolean {
  const toks = tokens(q);
  return toks.every((t) => hay.includes(" " + t));
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** [start, end) ranges in `text` to highlight: word-start matches of any token, merged. */
export function highlightRanges(text: string, q: string): [number, number][] {
  const toks = tokens(q);
  if (!toks.length) return [];
  const re = new RegExp("(?<![\\p{L}\\p{N}])(?:" + [...toks].sort((a, b) => b.length - a.length).map(esc).join("|") + ")", "giu");
  const out: [number, number][] = [];
  for (const m of text.matchAll(re)) {
    const a = m.index!, b = a + m[0].length;
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

/** The always-visible one-liner (first sentence, capped) and the rest of the description. */
export function splitDesc(desc: string | undefined, cap = 150): { short: string; rest: string } {
  const d = (desc ?? "").trim();
  if (!d) return { short: "", rest: "" };
  const first = d.split(/(?<=[.!?])\s+(?=[A-Z"“])/)[0];
  if (first.length <= cap) return { short: first, rest: d.slice(first.length).trim() };
  const cut = first.lastIndexOf(" ", cap - 1);
  const at = cut > 40 ? cut : cap;
  return { short: first.slice(0, at).replace(/[\s,;:]+$/, "") + "…", rest: d };
}

export const isChanged = (o: Opt, cur: Settings) => cur[o.id] !== undefined && cur[o.id] !== o.default;

/** One group's options in display order: children directly under their parent, with their nesting depth. */
export function orderGroup(opts: Opt[]): { opt: Opt; depth: number }[] {
  const ids = new Set(opts.map((o) => o.id));
  const kids = new Map<string, Opt[]>();
  const roots: Opt[] = [];
  for (const o of opts) {
    if (o.parent && ids.has(o.parent) && o.parent !== o.id) (kids.get(o.parent) ?? kids.set(o.parent, []).get(o.parent)!).push(o);
    else roots.push(o);
  }
  const out: { opt: Opt; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (o: Opt, depth: number) => {
    if (seen.has(o.id)) return;
    seen.add(o.id); out.push({ opt: o, depth });
    for (const k of kids.get(o.id) ?? []) walk(k, depth + 1);
  };
  for (const o of roots) walk(o, 0);
  for (const o of opts) walk(o, 0); // a parent cycle would leave options unreachable: still show them
  return out;
}

/** Is this option's own parent condition met (ignoring grandparents)? */
function parentOk(o: Opt, parent: Opt | undefined, cur: Settings): boolean {
  if (!parent) return true;
  const v = cur[parent.id] ?? parent.default;
  if (o.parentValue != null) return Array.isArray(o.parentValue) ? o.parentValue.includes(String(v)) : String(v) === o.parentValue;
  return v === true;
}

/** An option is usable only while every option above it is on (or has the value it needs). */
export function isActive(o: Opt, cur: Settings, map: Map<string, Opt>): boolean {
  for (let x: Opt | undefined = o, n = 0; x && x.parent && n < 8; x = map.get(x.parent), n++) {
    if (!parentOk(x, map.get(x.parent), cur)) return false;
  }
  return true;
}

/** The nearest option above `o` that is off, for the "turn on X first" hint. */
export function blockingParent(o: Opt, cur: Settings, map: Map<string, Opt>): Opt | undefined {
  let blocker: Opt | undefined;
  for (let x: Opt | undefined = o, n = 0; x && x.parent && n < 8; x = map.get(x.parent), n++) {
    const p = map.get(x.parent);
    if (p && !parentOk(x, p, cur)) blocker = p; // keeps the top-most failing ancestor
  }
  return blocker;
}
