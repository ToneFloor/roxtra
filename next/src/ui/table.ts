import type { Column, Table } from "./api";
import { iDown } from "./icons";
import { attr, h, icon, real, use } from "./index";
import { rows } from "./list";

const CSS = `
.k-tl{--pad:12px}
.k-tl>.k-hr{position:sticky;top:0;z-index:1;display:grid;align-items:center;height:40px;background:var(--rx-surface-0);box-shadow:0 1px var(--rx-line);font-size:13px;color:var(--rx-text-muted)}
.k-tl :is(.k-hr,.k-rw)>*{min-width:0;padding:0 var(--pad);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.k-tl .k-n{justify-self:end;font-variant-numeric:tabular-nums}
.k-tl .k-hr button{display:flex;align-items:center;gap:2px;height:32px;padding:0;border:0;background:none;font-weight:600;color:inherit;cursor:pointer}.k-tl .k-hr button:hover,.k-tl [aria-sort] button{color:var(--rx-text-strong)}
.k-tl .k-hr .k-n button{flex-direction:row-reverse}
.k-tl .k-hr .k-ic{opacity:0;transition:opacity var(--rx-dur-1) var(--rx-ease),rotate var(--rx-dur-2) var(--rx-ease)}.k-tl [aria-sort] .k-ic{opacity:1}.k-tl [aria-sort=ascending] .k-ic{rotate:180deg}
.k-tl .k-rw{display:grid;align-items:center;box-shadow:0 1px var(--rx-line)}`;

export const table: Table = <T>(o: { label: string; columns: readonly Column<T>[]; items: readonly T[]; key(item: T): string; rowHeight?: number; scroller?: HTMLElement; signal: AbortSignal }) => {
  use(CSS);
  // a plain "2fr" grows with its content, so the header and the rows would not line up
  const grid = `grid-template-columns:${o.columns.map(({ width = "1fr" }) => (width.endsWith("fr") ? `minmax(0,${width})` : width)).join(" ")}`;
  let all = o.items, by: Column<T> | null = null, down = true;
  const sorted = () => { const f = by?.sort; return f ? [...all].sort((a, b) => (down ? f(b, a) : f(a, b))) : all; };
  const heads = o.columns.map((c) => {
    const b = c.sort ? h("button", { type: "button" }, c.label, icon(iDown, 16)) : null, el = h("div", { role: "columnheader", class: c.num ? "k-n" : null }, b ?? c.label);
    // numbers start with the biggest, words with A
    b?.addEventListener("click", (e) => { if (!real(e)) return; down = by === c ? !down : !!c.num; by = c; draw(); body.items(sorted()); });
    return { c, el };
  });
  const draw = () => { for (const x of heads) attr(x.el, "aria-sort", x.c === by ? (down ? "descending" : "ascending") : null); };
  const body = rows<T>({ ...o, rowHeight: o.rowHeight ?? 48, row: (item) => h("div", { class: "k-rw", style: grid, role: "presentation" }, ...o.columns.map((c) => h("div", { role: "cell", class: c.num ? "k-n" : null }, c.cell(item)))) }, { all: null, one: "row" });
  const el = h("div", { class: "k-tl", role: "table", "aria-label": o.label, "aria-rowcount": all.length + 1 }, h("div", { class: "k-hr", role: "row", style: grid }, ...heads.map((x) => x.el)), body.el);
  return { el, items(next: readonly T[]) { all = next; attr(el, "aria-rowcount", next.length + 1); body.items(sorted()); } };
};
