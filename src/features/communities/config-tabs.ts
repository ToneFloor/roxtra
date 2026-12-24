// The tabs of the Community tools. Each is its own file and starts working when it is first opened; it stays as it was when the user opens it again.
// Back in the browser tab after a minute or more, a tab that offers `renew` reads its rows again: the one on screen at once, another when it is opened.
import { h, type Ctx } from "../../core";
import { again, back, wait } from "../../core/again";
import { freshViewer, type Life } from "../../core/net";
import { failed, skeleton, swap, tabs } from "../../ui/flow.shared";
import { isAbort, membership, sorry, type Page } from "./api";
import { configSection, type Me } from "./members";
import type { Pager } from "./pager";
import { configureId } from "./public";

export type Place = {
  readonly page: Ctx;
  /** Ends when the card goes or the page shows another community. */ readonly life: AbortController;
  /** The card's element in the page, for a view that must live outside our root. */ readonly host: HTMLElement;
  readonly gid: number; readonly me: number;
};
export type Tools = Place & {
  readonly my: Me | null;
  /** How this tab reads its rows again. false: not now, so at the next occasion. */ renew(run: () => Promise<boolean>): void;
};
/** Still the community on screen? */
export const here = (c: Place): boolean => !c.life.signal.aborted && configureId(location.search) === c.gid;
/** "" while it is still that community and, says Roblox, still that account; else what to tell the user. Asked before anything is trusted, saved or shared under their name. */
export const stale = async (c: Place): Promise<string> => {
  const who = here(c) ? await freshViewer(c.life) : null;
  return who === undefined ? "Couldn't check who is logged in. Try again." : who === c.me && here(c) ? "" : "The logged-in account or page changed. Reload the page, then try again.";
};

const MORE = 100; // pages past the old length, as many as "Load all"
/** The ticked rows of a list, by user id. */
type Ticks<T> = { readonly picked: Set<number>; id(row: T): number };
type Rows<T> = { gap: number; read(raw: unknown): T[]; add(have: readonly T[], more: T[]): readonly T[]; draw(): void };
/** Reads as many rows as `list` has, from the top, and then puts them in place of the old ones all at once. `o` is what `list` was made with.
 *  With `ticks` it reads on until every ticked row was seen; a tick whose row is gone goes too, so what is counted is what a run reaches.
 *  false, and nothing changed: the list became another one meanwhile, or `free` says no. */
export async function reread<T>(life: Life, list: Pager<T>, o: Rows<T>, ask: (life: Life, cursor: string) => Promise<Page>, free = () => true, ticks?: Ticks<T>): Promise<boolean> {
  const had = list.all, ok = () => free() && !list.busy && list.all === had;
  const ends: { n: number; next: string | null }[] = [], ticked = (x: T) => !!ticks?.picked.has(ticks.id(x));
  const gone = () => { const seen = new Set(ticks && rows.map(ticks.id)); return [...ticks?.picked ?? []].filter((x) => !seen.has(x)); };
  let rows: readonly T[] = [], next: string | null = "", more = 0;
  do {
    if (next) await wait(o.gap);
    if (!ok()) return false;
    const now: string = next, got = await ask(life, now);
    rows = o.add(rows, o.read(got.raw));
    next = got.next !== now ? got.next : null;
    ends.push({ n: rows.length, next });
  } while (next && (rows.length < had.length || (gone().length && more++ < MORE))); // shortcut: a tick pushed down more than MORE pages is taken off, look that member up if it ever happens
  if (!ok()) return false;
  for (const x of gone()) ticks!.picked.delete(x);
  const last = rows.reduce((at, x, i) => (ticked(x) ? i : at), -1), end = ends.find((e) => e.n >= had.length && e.n > last) ?? ends.at(-1)!; // pages read for a tick that is gone would only make the next time longer
  rows = rows.slice(0, end.n); next = end.next;
  const old = new Map(had.map((x) => [JSON.stringify(x), x])), same = rows.map((x) => { const k = JSON.stringify(x), was = old.get(k); old.delete(k); return was ?? x; }); // a row that did not change keeps its place on screen
  const { draw } = o;
  o.draw = () => {}; // the list is empty for a moment: nobody may see that
  await list.restart((l, cursor) => (cursor ? ask(l, cursor) : Promise.resolve({ raw: { data: [] }, next })));
  o.draw = draw;
  list.edit(() => same);
  return true;
}

const LOAD = {
  members: async (c: Tools) => (await import("./config-members")).members(c),
  roles: async (c: Tools) => (await import("./config-roles")).roles(c),
  audit: async (c: Tools) => (await import("./config-audit")).audit(c),
  revenue: async (c: Tools) => (await import("./config-revenue")).revenue(c),
} as const;
type Tab = keyof typeof LOAD;

export async function tools(at: Place): Promise<HTMLElement> {
  const my = await membership(at.life, at.gid, at.me); // null: not allowed, so only what every member may see. No answer is an error, with Try again
  const list = ([["members", "Members", true], ["roles", "Roles", true], ["audit", "Audit log", !!my?.viewAudit], ["revenue", "Revenue analytics", !!my?.money]] as const).filter((t) => t[2]).map(([value, label]) => ({ value, label }));
  const made = new Map<Tab, HTMLElement>(), wanted = (): Tab => list.find((t) => t.value === configSection(location.hash))?.value ?? "members";
  const renew = new Map<Tab, () => Promise<boolean>>(), old = new Set<Tab>();
  let open = wanted();
  const fresh = () => void again(at.life, at.page.name, async () => {
    const v = open;
    if (!old.delete(v)) return;
    let done = false;
    try { done = await renew.get(v)!(); } catch (e) { if (!isAbort(e)) throw e; } finally { if (!done) old.add(v); }
  });
  const panel = (v: Tab) => {
    open = v; fresh();
    let box = made.get(v);
    if (!box) {
      made.set(v, box = h("div", { "data-tab": v }, skeleton("text", { count: 4 })));
      const mine = box;
      const go = () => { LOAD[v]({ ...at, my, renew: (run) => { renew.set(v, run); } }).then((el) => { void swap(mine, el); }, (e: unknown) => { void swap(mine, failed(sorry(e, "this tab"), e, () => { void swap(mine, skeleton("text", { count: 4 })); go(); })); }); };
      go();
    }
    return box;
  };
  const bar = tabs<Tab>({ label: "Community tools", value: wanted(), tabs: list, panel });
  at.page.on(navigation, "currententrychange", () => { if (here(at) && list.some((t) => t.value === configSection(location.hash))) bar.set({ value: wanted() }); }, { signal: at.life.signal }); // follows Roblox's own menu
  back(() => { for (const v of renew.keys()) old.add(v); at.page.near(bar.el, fresh); return true; }, at.life.signal); // a closed card reads when it is opened
  return bar.el;
}
