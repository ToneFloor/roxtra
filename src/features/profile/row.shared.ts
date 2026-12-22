// Category tabs and the row that scrolls sideways: for the sections further down, which load when somebody gets there.
import { h } from "../../core";
import { enter, icon, mount, pageCss } from "../../ui";
import { tabs } from "../../ui/flow.shared";
import { CHEVRON } from "./page.shared";

/** A few new cards come in one after the other; the rest are simply there. (The kit's own enterAll sits in a 2nd file no profile needs at its start.) */
export const enterAll = (els: readonly HTMLElement[]): void => { els.slice(0, 8).forEach((el, i) => void enter(el, { delay: i * 30 })); };

/** The kit's tabs over a row that stays the caller's own. `pick` runs for a real press only. */
export function categories<T extends string>(label: string, names: readonly T[], first: T, pick: (name: T) => void): { el: HTMLElement; rename(name: T, text: string): void } {
  let now = first;
  const el = h("div", { class: "rx-cats" }), bar = tabs<T>({ label, value: first, tabs: names.map((n) => ({ value: n, label: n })), panel: (n) => { if (n !== now) { now = n; pick(n); } return null; } }).el;
  mount(el, { css: ".k-tb{margin:0}.k-tb>button{height:36px}.k-tp{display:none}" }).box.append(bar);
  const all = [...bar.querySelectorAll("[role=tab]")];
  for (const t of all) t.removeAttribute("aria-controls"); // the kit's panel stays empty: the row under the tabs is the panel
  return { el, rename(n, text) { const label = all[names.indexOf(n)]?.firstChild; if (label) label.textContent = text; } };
}

const ROW = `
.rx-wr-scroll{position:relative}
.rx-wr-row{display:flex;gap:12px;overflow-x:auto;scroll-behavior:smooth;scrollbar-width:none}.rx-wr-row::-webkit-scrollbar{display:none}
.rx-wr-scroll .rx-arrow{position:absolute;top:var(--rx-at,56px);z-index:5;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-2);cursor:pointer;transition:opacity var(--rx-dur-2) var(--rx-ease),visibility var(--rx-dur-2),scale var(--rx-dur-1) var(--rx-ease)}
.rx-wr-scroll .rx-arrow[hidden]{display:grid!important;opacity:0;visibility:hidden}.rx-wr-scroll .rx-arrow:active{scale:.94}
.rx-wr-scroll .rx-arrow:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
.rx-prev{left:-20px}.rx-prev svg{transform:scaleX(-1)}.rx-next{right:-20px}
.rx-wr-head{display:flex;align-items:center;gap:12px;margin-bottom:12px;min-height:28px}.rx-wr-head h2{margin:0}
@media(prefers-reduced-motion:reduce){.rx-wr-row{scroll-behavior:auto}}html[data-rx-still] .rx-wr-row{scroll-behavior:auto}`;
/** One row that scrolls sideways, with an arrow on each side while there is more that way. `end`: runs near the right end, to add more. */
export function sideways(row: HTMLElement, end?: () => void): { el: HTMLElement; check(): void } {
  pageCss(ROW);
  row.classList.add("rx-wr-row");
  const arrow = (dir: 1 | -1) => {
    const b = h("button", { type: "button", class: `rx-arrow ${dir < 0 ? "rx-prev" : "rx-next"}`, "aria-label": dir < 0 ? "Scroll left" : "Scroll right", hidden: true }, icon(CHEVRON));
    b.addEventListener("click", () => row.scrollBy({ left: dir * row.clientWidth * 0.8 }));
    return b;
  };
  const prev = arrow(-1), next = arrow(1);
  const check = () => {
    const { scrollLeft: x, clientWidth: w, scrollWidth: all } = row;
    prev.hidden = x < 1; next.hidden = x + w >= all - 1;
    if (end && w && x + w * 2 > all) end();
  };
  row.addEventListener("scroll", check, { passive: true });
  new ResizeObserver(check).observe(row);
  return { el: h("div", { class: "rx-wr-scroll" }, prev, row, next), check };
}

/** A picture that fades in when it is there. */
export function picture(src: Promise<string | null>, o: { alt?: string; class?: string } = {}): HTMLImageElement {
  const img = h("img", { alt: o.alt ?? "", class: o.class, loading: "lazy" });
  img.addEventListener("error", () => img.removeAttribute("src")); // a picture that fails leaves what was under it, never a broken one
  void src.then((u) => { if (!u) return; img.src = u; void img.decode().then(() => enter(img, { from: "fade" }), () => {}); }, () => {});
  return img;
}
