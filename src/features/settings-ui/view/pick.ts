// Which settings a search and "Your changes" show, and what a row says about itself. Pure.
import { blocker, isChanged, type More, type Opt, type Values } from "../model";
import { highlightRanges, matches, norm, tokens } from "../search";

export type Picked = {
  readonly show: ReadonlySet<string>;
  /** Not asked for, but a shown setting hangs on them. */
  readonly context: ReadonlySet<string>;
};
export type PickInput = {
  /** null: what was changed. */
  readonly q: string | null;
  readonly opts: readonly Opt[];
  readonly map: ReadonlyMap<string, Opt>;
  readonly cur: Values;
  readonly more: Readonly<Record<string, More>>;
  /** Being edited right now: must not leave the list under the user's hands. */
  readonly busy: (id: string) => boolean;
};
export function pick({ q, opts, map, cur, more, busy }: PickInput): Picked {
  const show = new Set<string>(), context = new Set<string>();
  for (const o of opts) if (q === null ? isChanged(o, cur) || busy(o.id) : matches(more[o.id]?.words ?? "", q)) show.add(o.id);
  for (const id of show) for (let p = map.get(id)?.parent, n = 0; p && n < 8; p = map.get(p)?.parent, n++) if (map.has(p) && !show.has(p)) context.add(p);
  return { show, context };
}

/** The line under a found setting: what it does, and when the words are not in there, the choice or the sentence that has them. */
export function foundText(o: Opt, q: string, long: string): string {
  if (!tokens(q).length || matches(` ${norm(`${o.title} ${o.short}`)}`, q)) return o.short;
  const c = o.choices?.find((x) => matches(` ${norm(x.label)}`, q));
  if (c) return `${o.short} Options include “${c.label}”.`;
  return long.split(/(?<=[.!?])\s+/).find((s) => highlightRanges(s, q).length) ?? o.short;
}

/** What to say, and where to go, when another setting keeps this one off. `off` without words: the switch right above it is off, which everybody sees. */
export function blocked(o: Opt, cur: Values, map: ReadonlyMap<string, Opt>): { off: boolean; why?: { text: string; to: string } } {
  const b = blocker(o, cur, map);
  if (!b) return { off: false };
  const up = (id: string | undefined) => id ? map.get(id) : undefined, line = [o, up(o.parent), up(up(o.parent)?.parent)];
  const hangs = line.find((x) => x?.parent === b.id && x.parentValue != null), want = ([] as string[]).concat((hangs?.parentValue as string | string[] | undefined) ?? []);
  if (!hangs && line.some((x) => x?.parent === b.id)) return { off: true };
  const names = (b.choices ?? []).filter((c) => want.includes(c.value)).map((c) => c.label);
  return { off: true, why: { text: names[2] ? `Choose another option in ${b.title}` : names[0] ? `Choose ${names.join(" or ")} in ${b.title}` : `Turn on ${b.title}`, to: b.id } };
}
