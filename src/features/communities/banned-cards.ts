// A titled section with cards that loads when it is almost on screen. "Nothing", "not shared" and "did not work" each say so in their own words.
import { h, type Ctx } from "../../core";
import { button } from "../../ui";
import { emptyState, skeleton, swap } from "../../ui/flow.shared";
import { list } from "../../ui/list.shared";
import { isAbort, statusOf } from "./api";
import { blockedKind, blockedText, mayRetry } from "./banned";
import { full } from "./format";

export type Cards<T> = {
  readonly id: string; readonly title: string; /** "friends", inside sentences. */ readonly what: string; readonly empty: string;
  /** Shown before "Show all". */ readonly first: number;
  readonly minWidth: number; readonly height: number;
  load(): Promise<{ readonly list: readonly T[]; /** There are more than these. */ readonly more?: boolean }>;
  /** How many there are when the list is not shared. */ total?(): Promise<number | null>;
  key(x: T): string; row(x: T): HTMLElement;
};
/** One card. `sub` may come later. */
export function tile(o: { href: string; pic: HTMLElement; name: string; sub: string; square?: boolean }): { el: HTMLElement; set(name: string, sub: string): void } {
  const name = h("span", { class: "t" }), sub = h("span", { class: "small muted" }), el = h("a", { class: o.square ? "tile square" : "tile", href: o.href }, o.pic, name, sub);
  const set = (n: string, s: string) => { name.textContent = el.title = n; sub.textContent = s; };
  set(o.name, o.sub);
  return { el, set };
}

const box = (id: string, title: HTMLElement, ...rest: (HTMLElement | null)[]): HTMLElement => h("section", { class: "card", "data-rx-section": id }, title, ...rest);

/** The list with its "Show all" button. */
export function grid<T>(ctx: Ctx, o: Pick<Cards<T>, "title" | "first" | "minWidth" | "height" | "key" | "row">, start: readonly T[]): { el: HTMLElement; items(next: readonly T[]): void; refresh(): void } {
  let all = start, open = false;
  const cards = list<T>({ label: o.title, items: all.slice(0, o.first), key: o.key, row: o.row, rowHeight: o.height, gap: 12, minWidth: o.minWidth, signal: ctx.signal });
  const more = button({ label: "", kind: "quiet", onPress: () => { open = !open; draw(); } });
  const draw = () => { more.el.hidden = all.length <= o.first; more.set({ label: open ? "Show fewer" : `Show all ${full(all.length)}` }); cards.items(open ? all : all.slice(0, o.first)); };
  draw();
  return { el: h("div", null, cards.el, h("div", { class: "more" }, more.el)), items: (next) => { all = next; open = false; draw(); }, refresh: cards.refresh };
}

export function section<T>(ctx: Ctx, o: Cards<T>): HTMLElement {
  const title = h("h2", null, o.title), body = h("div", null, skeleton("box", { height: o.height })), el = box(o.id, title, body);
  const load = async () => {
    try {
      const r = await o.load();
      if (r.list.length) title.textContent = `${o.title} (${full(r.list.length)}${r.more ? "+" : ""})`;
      void swap(body, r.list.length ? grid(ctx, o, r.list).el : h("p", { class: "muted" }, o.empty));
    } catch (e) {
      if (isAbort(e)) return;
      const kind = blockedKind(statusOf(e)), again = button({ label: "Try again", size: "s", onPress: () => { again.set({ busy: true }); void load(); } });
      const text = blockedText(kind, o.what, mayRetry(kind) ? null : await o.total?.() ?? null);
      void swap(body, mayRetry(kind) ? emptyState({ title: text, action: again.el }) : h("p", { class: "muted" }, text));
    }
  };
  ctx.near(el, () => { void load(); });
  return el;
}
