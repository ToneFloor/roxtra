// Which settings a view shows. Pure.
import { blocker, isChanged, QUICK, tabOf, type More, type Opt, type Values } from "../model";
import { matches, norm, tokens } from "../search";

export type Where = "quick" | "changed" | "manage" | "tab" | "search";
export type Picked = {
  readonly show: ReadonlySet<string>;
  /** Not asked for, but a shown setting hangs on them. */
  readonly context: ReadonlySet<string>;
};
export type PickInput = {
  readonly where: Where;
  /** The tab's name, or the search text. */
  readonly what: string;
  readonly opts: readonly Opt[];
  readonly map: ReadonlyMap<string, Opt>;
  readonly cur: Values;
  readonly more: Readonly<Record<string, More>>;
  /** Quick settings whose children are unfolded. */
  readonly unfolded: ReadonlySet<string>;
  /** Being edited right now: must not leave the list under the user's hands. */
  readonly busy: (id: string) => boolean;
};

export function childrenOf(id: string, opts: readonly Opt[]): string[] {
  const out: string[] = [];
  const walk = (p: string) => { for (const o of opts) if (o.parent === p && !out.includes(o.id)) { out.push(o.id); walk(o.id); } };
  walk(id);
  return out;
}

export function pick({ where, what, opts, map, cur, more, unfolded, busy }: PickInput): Picked {
  const show = new Set<string>(), context = new Set<string>();
  if (where === "manage") return { show, context };
  if (where === "quick") {
    for (const id of QUICK) if (map.has(id)) { show.add(id); if (unfolded.has(id)) for (const kid of childrenOf(id, opts)) show.add(kid); }
    return { show, context };
  }
  for (const o of opts) {
    if (where === "tab" ? tabOf(o) === what : where === "changed" ? isChanged(o, cur) || busy(o.id) : matches(more[o.id]?.words ?? "", what)) show.add(o.id);
  }
  if (where !== "tab") for (const id of show) {
    const o = map.get(id), up = (p: string | undefined, n = 0): void => { if (!p || n > 8) return; if (map.has(p) && !show.has(p)) context.add(p); up(map.get(p)?.parent, n + 1); };
    up(o?.parent);
    if (o?.requires) up(o.requires);
  }
  return { show, context };
}

/** The line under a found setting. A choice that matched, but shows nowhere in the text, is named. */
export function foundText(o: Opt, q: string): string {
  if (!tokens(q).length || !o.choices || matches(` ${norm(`${o.title} ${o.short}`)}`, q)) return o.short;
  const c = o.choices.find((x) => matches(` ${norm(x.label)}`, q));
  return c ? `${o.short} Options include “${c.label}”.` : o.short;
}

/** What to say, and where to go, when another setting keeps this one off. */
export function blockText(o: Opt, cur: Values, all: ReadonlyMap<string, Opt>, here: ReadonlyMap<string, Opt>): { text: string; to: string | null } | null {
  const b = blocker(o, cur, all);
  if (!b) return null;
  if (!here.has(b.id)) return { text: `Requires ${b.title} in full ROXTRA settings`, to: null };
  const hangs = [o, ...[o.parent, map(o.parent)?.parent].map((id) => map(id))].find((x) => x?.parent === b.id && x.parentValue != null), want = ([] as string[]).concat((hangs?.parentValue as string | string[] | undefined) ?? []);
  const names = (b.choices ?? []).filter((c) => want.includes(c.value)).map((c) => c.label);
  return { text: names[2] ? `Choose another option in ${b.title}` : names[0] ? `Choose ${names.join(" or ")} in ${b.title}` : `Turn on ${b.title}`, to: b.id };
  function map(id: string | undefined) { return id ? all.get(id) : undefined; }
}
