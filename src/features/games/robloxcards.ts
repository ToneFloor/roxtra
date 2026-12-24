// Roblox's own pass cards in its Store tab: which card is which pass, and hiding, ordering and labelling them.
// Their signed-in markup was never captured, so a card is found by its link or name, never by a class.
import { h, type Ctx } from "../../core";
import { afterLoad } from "../../core/loaded";
import { reorder } from "../../ui/flow.shared";
import { matchCards, type StoreItem } from "./logic/items";
import { positiveId } from "./logic/read";

export type View = { shown: readonly StoreItem[]; sorted: boolean; line: (i: StoreItem) => string };

export function robloxCards(ctx: Ctx, own: HTMLElement, changed: () => void) {
  // a card has room for our line before the line comes
  ctx.style('.rx-gs-inl{margin-top:4px;padding:0 6px;font-size:12px;line-height:16px;color:var(--rx-text-muted)}#store li.real-game-pass:not(:has(>.rx-gs-inl))::after{content:"";display:block;height:20px}');
  let cards = new Map<number, HTMLElement>(), first = new Map<HTMLElement, HTMLElement[]>(), moved = false;
  const lines = new Map<HTMLElement, HTMLElement>();

  // Roblox fills its pane a second or two after the tab opens. Until then every pass counts as one it will show: ours would stand above its cards and go away again
  let drawn = false;
  afterLoad(ctx, 5000, () => { if (!drawn) { drawn = true; changed(); } }); // nothing came: ours are all there is

  /** From the link or name up to the whole card: a list row, or the last box that holds no other pass. */
  const cardOf = (el: HTMLElement, others: readonly HTMLElement[]): HTMLElement => {
    let c = el;
    for (let p = c.parentElement; p && p.id !== "store" && c.localName !== "li"; c = p, p = p.parentElement) {
      const box = p, me = c;
      if (others.some((o) => o !== el && box.contains(o)) || [...box.children].some((x) => x !== me && x.localName === me.localName && x.className === me.className)) break;
    }
    return c;
  };
  const find = (items: readonly StoreItem[]): Map<number, HTMLElement> => {
    const found = [...document.querySelectorAll<HTMLElement>("#store :is(a,div,span,p,h2,h3,h4,h5)")].filter((el) => !own.contains(el) && !el.closest(".rx-gs-inl"))
      .map((el) => ({ el, id: el instanceof HTMLAnchorElement ? positiveId(/\/game-pass\/(\d+)/.exec(el.href)?.[1]) : null, text: el.childElementCount ? "" : el.textContent ?? "" })).filter((x) => x.id !== null || x.text.trim());
    const hits = [...matchCards(found, items)].map(([id, at]) => [id, found[at]!.el] as const), els = hits.map(([, el]) => el);
    return new Map(hits.map(([id, el]) => [id, cardOf(el, els)]));
  };
  /** Put `order` into the places its cards take now. Cards we could not match keep theirs. */
  const refill = (parent: HTMLElement, order: readonly HTMLElement[]) => {
    const marks = [...parent.children].filter((c) => order.includes(c as HTMLElement)).map((c) => { const m = document.createComment(""); c.before(m); return m; });
    marks.forEach((m, i) => m.replaceWith(order[i]!));
  };

  // Roblox filled or redrew its pane
  let due = false;
  const soon = () => { if (due) return; due = true; ctx.after(150, () => { due = false; changed(); }); };
  ctx.each(`#store :is(a[href*="/game-pass/"],li,div,p,span)`, (el) => { if (own.contains(el) || el.closest(".rx-gs-inl")) return; soon(); return soon; });

  const apply = (v: View) => {
    const at = new Map(v.shown.map((i, n) => [i.id, n])), parents = new Map<HTMLElement, HTMLElement[]>();
    for (const [id, card] of cards) {
      if (at.has(id)) card.style.removeProperty("display"); else card.style.setProperty("display", "none", "important");
      const p = card.parentElement;
      if (p) parents.set(p, [...parents.get(p) ?? [], card]);
    }
    const n = new Map([...cards].map(([id, card]) => [card, at.get(id) ?? 1e6]));
    for (const [p, list] of parents) {
      if (/flex|grid/.test(getComputedStyle(p).display)) for (const c of list) c.style.order = v.sorted ? String(n.get(c)! + 1) : "";
      else if (v.sorted || moved) refill(p, v.sorted ? [...list].sort((a, b) => n.get(a)! - n.get(b)!) : first.get(p)?.filter((c) => list.includes(c)) ?? list); // only a picked sort moves a card
    }
    moved = v.sorted;
  };
  const back = () => { for (const c of cards.values()) { c.style.removeProperty("display"); c.style.order = ""; } if (moved) for (const [p, list] of first) if (p.isConnected) refill(p, list.filter((c) => c.parentElement === p)); };
  ctx.undo(() => { back(); for (const l of lines.values()) l.remove(); });

  return {
    /** Find the cards again. Call it when the items or Roblox's pane changed, not for a search. */
    match(items: readonly StoreItem[]): ReadonlyMap<number, HTMLElement> {
      if (!(drawn ||= !!document.querySelector("#store :is(li,.section-content-off)"))) return new Map(items.map((i) => [i.id, own]));
      const now = find(items), same = now.size === cards.size && [...now].every(([id, c]) => cards.get(id) === c);
      if (same) return cards;
      cards = now; moved = false; first = new Map();
      for (const c of now.values()) { const p = c.parentElement; if (p && !first.has(p)) first.set(p, ([...p.children] as HTMLElement[]).filter((x) => [...now.values()].includes(x))); }
      return cards;
    },
    show(v: View, items: readonly StoreItem[]): void {
      const [p] = [...first.keys()];
      if (p && first.size === 1) void reorder(p, () => apply(v)); else apply(v);
      for (const i of items) {
        const card = cards.get(i.id), text = v.line(i), old = card && lines.get(card);
        if (!text) old?.remove(); // it went off sale
        if (!card || !text) continue;
        if (old?.isConnected && old.parentElement === card) { if (old.textContent !== text) old.textContent = text; continue; }
        const el = h("div", { class: "rx-gs-inl" }, text);
        lines.set(card, el); card.append(el);
      }
    },
  };
}
