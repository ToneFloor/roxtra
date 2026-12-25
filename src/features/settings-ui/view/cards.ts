// The groups of sections.ts as cards: a heading, one sentence, a line per setting. Options of a setting are folded under it, and what few people
// need under "more". Rows are made when they are first shown. The same cards show what a search or "Your changes" found.
import { iDown } from "../../../ui/icons";
import { isChanged, order, type More, type Opt, type Values } from "../model";
import { addressOf, SECTIONS, type Group, type Section } from "../sections";
import { button, collapse, h } from "./kit";
import { blocked, foundText, type Picked } from "./pick";
import { makeRow, plain, type Row, type RowEnv } from "./row";

/** As many lines a group shows. One or two more are not worth a button. */
const LINES = 7;
type Item = { readonly o: Opt; readonly kids: readonly { readonly opt: Opt; readonly depth: number }[]; readonly box: HTMLElement };
export type Card = {
  readonly key: string; readonly section: Section; readonly group: Group;
  /** Every setting here, options included. */
  readonly ids: readonly string[];
  readonly el: HTMLElement;
  /** Where the theme packs go. */
  readonly body: HTMLElement;
  reset: ReturnType<typeof button>;
};
export type Found = { readonly picked: Picked; readonly q: string; readonly more: Readonly<Record<string, More>>; /** "Your changes": a way back per setting and per group. */ readonly changed: boolean };
export type CardEnv = Omit<RowEnv, "fold" | "jump"> & { values(): Values; go(key: string): void; resetGroup(card: Card): void };

export function makeCards(all: readonly Opt[], map: ReadonlyMap<string, Opt>, env: CardEnv) {
  const rows = new Map<string, Row>(), home = new Map<string, { card: Card; item: Item }>(), open = new Set<string>(), whole = new Set<Card>();
  const families = new Map<string, Item>();
  for (const { opt, depth } of order(all)) {
    if (!depth) families.set(opt.id, { o: opt, kids: [], box: h("div", { class: "kids", hidden: true }) });
    else ([...families.values()].at(-1)!.kids as { opt: Opt; depth: number }[]).push({ opt, depth });
  }

  const cards = SECTIONS.flatMap((section) => section.groups.map((group): Card & { draw(f: Found | null): string[] } => {
    const items = group.ids.split(" ").flatMap((id) => families.get(id) ?? []), first = h("div"), rest = h("div", { hidden: true });
    const from = h("button", { type: "button", class: "from", onclick: () => env.go(card.key) }, section.title), n = items.length > LINES + 2 ? items.length - LINES : 0;
    const more = button({ label: `${n} more`, icon: iDown, kind: "quiet", size: "s", onPress: () => { const on = !whole.delete(card); if (on) { whole.add(card); card.draw(null); rest.hidden = true; } more.el.setAttribute("aria-expanded", String(on)); more.set({ label: on ? "Show fewer" : `${n} more` }); void collapse(rest, on); } });
    more.el.classList.add("rest-b"); more.el.setAttribute("aria-expanded", "false"); more.el.hidden = !n;
    const reset = button({ label: "Reset group", kind: "quiet", size: "s", onPress: () => env.resetGroup(card) });
    if (env.inRoblox) plain(reset);
    reset.el.setAttribute("aria-label", `Reset the ${group.title} group to its defaults`);
    items.forEach((x, i) => { const into = n && i >= LINES ? rest : first; into.append(document.createComment(x.o.id), x.box); });
    const card: Card & { draw(f: Found | null): string[] } = {
      key: addressOf(section, group), section, group, reset, body: first, ids: items.flatMap((x) => [x.o.id, ...x.kids.map((k) => k.opt.id)]),
      el: h("section", { class: "grp", "data-group": addressOf(section, group), hidden: true }, h("div", { class: "gh" }, h("h2", null, from, group.title), reset.el, h("p", { class: "muted" }, group.hint)), first, rest, more.el),
      /** null: as a section shows it. Gives the settings that are seen now, in order. */
      draw(f) {
        const seen: string[] = [], has = (id: string) => !!f && (f.picked.show.has(id) || f.picked.context.has(id));
        for (const x of items) {
          const id = x.o.id, on = f ? has(id) || x.kids.some((k) => has(k.opt.id)) : x.box.parentElement === first || whole.has(card);
          const old = rows.get(id);
          if (!on) { if (old) old.el.hidden = true; x.box.hidden = true; continue; }
          const kids = f ? x.kids.some((k) => has(k.opt.id)) : open.has(id);
          row(id).folded(f ? null : kids);
          say(id, f); seen.push(id);
          for (const k of x.kids) {
            const show = kids && (!f || has(k.opt.id));
            if (show) { say(k.opt.id, f); seen.push(k.opt.id); } else { const r = rows.get(k.opt.id); if (r) r.el.hidden = true; }
          }
          x.box.hidden = !kids; x.box.inert = false;
        }
        const gone = f ? !rest.querySelector(".row:not([hidden])") : !whole.has(card);
        rest.hidden = gone; more.el.hidden = !!f || !n; rest.inert = first.inert = false;
        return seen;
      },
    };
    if (items.length === 1) open.add(items[0]!.o.id); // a group of one: its options are what there is to see
    for (const item of items) for (const id of [item.o.id, ...item.kids.map((k) => k.opt.id)]) home.set(id, { card, item });
    return card;
  }));

  /** One row in the state it has in this view. */
  function say(id: string, f: Found | null): void {
    const r = row(id), hit = !!f?.picked.show.has(id);
    r.el.hidden = false;
    r.el.classList.toggle("ctx", !!f && !hit);
    r.find(hit ? f!.q : "", hit && f!.q ? foundText(r.o, f!.q, f!.more[id]?.more ?? "") : "");
    r.resettable(!!f?.changed && hit && isChanged(r.o, env.values()));
  }
  function row(id: string): Row {
    let r = rows.get(id);
    if (!r) {
      const { item } = home.get(id)!, kid = item.kids.find((k) => k.opt.id === id);
      r = makeRow(map.get(id)!, kid ? kid.depth - 1 : 0, kid ? 0 : item.kids.length, { ...env, fold, jump });
      rows.set(id, r);
      if (kid) { const after = item.kids.slice(item.kids.indexOf(kid) + 1).map((k) => rows.get(k.opt.id)?.el).find((x) => x); item.box.insertBefore(r.el, after ?? null); }
      else for (const c of item.box.parentElement!.childNodes) if (c.nodeType === 8 && c.nodeValue === id) { c.replaceWith(r.el); break; }
      paint(r);
    }
    return r;
  }
  function paint(r: Row): void {
    const v = env.values(), b = blocked(r.o, v, map);
    r.draw(v[r.o.id] ?? r.o.default);
    r.block(b.off, b.why);
  }
  function fold(id: string): void {
    const { item } = home.get(id)!, on = !open.delete(id);
    if (on) { open.add(id); for (const k of item.kids) say(k.opt.id, null); }
    row(id).folded(on);
    void collapse(item.box, on);
  }
  /** Go to a setting, wherever it is folded away. */
  function jump(id: string): void {
    const at = home.get(id);
    if (!at) return;
    if (at.item.o.id !== id) open.add(at.item.o.id);
    if (at.item.box.parentElement !== at.card.body) whole.add(at.card);
    env.go(at.card.key);
    const r = row(id);
    r.el.scrollIntoView({ block: "center" });
    r.focus();
  }
  return {
    cards, rows, paint, jump,
    of: (id: string) => home.get(id)?.card,
  };
}
export type Cards = ReturnType<typeof makeCards>;
