// Loaded on the first press on Explorer, Content, Texture or Mesh: the file reader and its window. Read-only: the file is read on this computer, never
// run, changed or sent. The idea is from BTRoblox; the code is Roxtra's own.
import { h, type Ctx } from "../../../core";
import { button, enter } from "../../../ui";
import { emptyState, failed, skeleton, swap, tabs } from "../../../ui/flow.shared";
import { list } from "../../../ui/list.shared";
import { openDialog } from "../../../ui/window.shared";
import { thumb } from "../../../core/lookups";
import { asker } from "../ask";
import { fromOf, iSave } from "./buttons";
import { AssetFileError, fileBytes, fileMessage, saveModel } from "./fetch.shared";
import { assetIdsIn, contentRefs, LIMITS, RbxmError, readModel, type RModel, type RNode } from "./rbxm.shared";
import type { Ref } from "./kind";
import { openRows, type Row } from "./tree";

export const refs = async (bytes: Uint8Array, signal: AbortSignal): Promise<Ref[]> => contentRefs(await readModel(bytes, signal));

const CSS = `
.view{height:min(52vh,440px)}
.tree{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:16px}
.side{overflow:auto;height:100%;overscroll-behavior:contain;scrollbar-width:thin}.side:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px;border-radius:var(--rx-r2)}
.row{display:flex;align-items:center;gap:8px;height:100%;padding-right:8px;border-radius:var(--rx-r1);cursor:pointer;white-space:nowrap}
.row:hover{background:var(--rx-hover)}.row[aria-selected=true]{background:var(--rx-press);color:var(--rx-text-strong)}
.row>svg{flex:none;width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2.5;transition:rotate var(--rx-dur-1) var(--rx-ease)}.row[aria-expanded=true]>svg{rotate:90deg}.row:not([aria-expanded])>svg{visibility:hidden}
.row>b{font-weight:400;color:inherit;overflow:hidden;text-overflow:ellipsis}.row[aria-selected=true]>b{font-weight:600}
dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 12px;margin:0}dt{color:var(--rx-text-muted)}dd{margin:0;overflow-wrap:anywhere;color:var(--rx-text-strong)}
.asset{display:flex;align-items:center;gap:12px;height:100%}.asset>.pic{flex:none;width:56px;height:56px;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:contain}.asset>div{min-width:0}.asset>div>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.foot{flex:1;align-self:center}
@media (max-width:640px){.tree{grid-template-columns:100%;grid-template-rows:minmax(0,3fr) minmax(0,2fr)}}`;

const problem = (e: unknown): string => (!(e instanceof RbxmError) ? fileMessage(e)
  : e.code === "zstd" ? "This file uses a newer compression that ROXTRA can't read yet. Use Download to open it in Roblox Studio."
  : e.code === "too-big" ? "This file is too large to show here. Use Download to open it in Roblox Studio." : "ROXTRA couldn't read this file.");
const link = (id: number) => h("a", { href: `https://create.roblox.com/store/asset/${id}`, target: "_blank", rel: "noopener" }, `Asset ${id}`);

export function open(ctx: Ctx, o: { id: number; name: string; tab: "explorer" | "content" }): void {
  const stop = new AbortController(), signal = AbortSignal.any([ctx.signal, stop.signal]), foot = h("span", { class: "small muted foot", role: "status" }), box = h("div", { class: "view" }, skeleton("text", { count: 8 }));
  const save = button({ label: "Download", icon: iSave, disabled: true, onPress: () => void saveModel(fromOf(ctx), o.id, o.name).catch((e: unknown) => { foot.textContent = fileMessage(e); }) });
  const w = openDialog({ title: o.name, body: box, actions: [foot, save.el], size: "l", css: CSS, onClose: () => stop.abort() });
  ctx.signal.addEventListener("abort", () => w.close(), { once: true, signal: stop.signal });
  const load = async (): Promise<void> => {
    try {
      const bytes = await fileBytes({ ask: asker, signal }, o.id);
      save.set({ disabled: false });
      const m = await readModel(bytes, signal);
      foot.textContent = `${m.count.toLocaleString("en-US")} instance${m.count === 1 ? "" : "s"} · ${m.format === "xml" ? "XML" : "binary"} file · ${(bytes.length / 1024).toFixed(1)} KB`;
      const views = tabs({ label: "What to show", value: o.tab, tabs: [{ value: "explorer", label: "Explorer" }, { value: "content", label: "Content" }], panel: (t) => (t === "explorer" ? tree(m, signal) : content(ctx, m, signal)) });
      box.className = "";
      void swap(box, views.el);
    } catch (e) { if (!signal.aborted) void swap(box, e instanceof AssetFileError && e.why === "network" ? failed("Couldn't reach Roblox.", null, () => { void swap(box, skeleton("text", { count: 8 })); void load(); }) : emptyState({ title: "This file can't be shown", text: problem(e) })); }
  };
  void load();
}

function tree(m: RModel, signal: AbortSignal): HTMLElement {
  if (!m.roots.length) return emptyState({ title: "This file has no instances" });
  const isOpen = new Set<RNode>(m.roots), props = h("div", { class: "side" }, h("p", { class: "muted" }, "Pick an instance to see its properties.")), side = h("div", { class: "side", role: "tree", tabindex: 0, "aria-label": "Instances" });
  for (const r of m.roots) for (const c of r.children) if (isOpen.size < 200) isOpen.add(c); // two levels to begin with
  let rows = openRows(m.roots, isOpen), picked: Row | null = null;
  const id = (r: Row) => `n${r.node.ref}`;
  const paint = (el: HTMLElement, r: Row) => {
    el.setAttribute("aria-selected", String(r.node === picked?.node));
    if (r.node.children.length) el.setAttribute("aria-expanded", String(isOpen.has(r.node)));
  };
  const all = list<Row>({ label: "Instances", items: rows, key: id, rowHeight: 28, scroller: side, signal, update: paint, row: (r) => {
    const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    arrow.setAttribute("viewBox", "0 0 24 24"); path.setAttribute("d", "M9 5l7 7-7 7"); arrow.append(path);
    const el = h("div", { class: "row", role: "treeitem", id: id(r), "aria-level": r.depth + 1, style: { paddingLeft: `${8 + Math.min(r.depth, 12) * 16}px` } }, arrow, h("b", null, r.node.name), h("span", { class: "small muted" }, r.node.className));
    el.addEventListener("click", () => { pick(r); toggle(r); });
    paint(el, r);
    return el;
  } });
  all.el.setAttribute("role", "group");
  const toggle = (r: Row, to = !isOpen.has(r.node)) => { if (!r.node.children.length || to === isOpen.has(r.node)) return; if (to) isOpen.add(r.node); else isOpen.delete(r.node); rows = openRows(m.roots, isOpen); all.items(rows); all.refresh(); };
  const pick = (r: Row) => {
    picked = r; all.refresh(); side.setAttribute("aria-activedescendant", id(r));
    const top = rows.findIndex((x) => x.node === r.node) * 28;
    if (top < side.scrollTop) side.scrollTop = top; else if (top + 28 > side.scrollTop + side.clientHeight) side.scrollTop = top + 28 - side.clientHeight;
    const dl = h("dl", null, h("dt", null, "Class"), h("dd", null, r.node.className), h("dt", null, "Name"), h("dd", null, r.node.name));
    for (const [k, v] of r.node.props) { const [asset] = assetIdsIn(v); dl.append(h("dt", null, k), h("dd", null, asset ? link(asset) : v)); }
    if (r.node.props.length === LIMITS.props) dl.append(h("dt", null, "More"), h("dd", null, `Only the first ${LIMITS.props} are shown.`));
    if (r.node.children.length) dl.append(h("dt", null, "Children"), h("dd", null, r.node.children.length.toLocaleString("en-US")));
    props.replaceChildren(dl); void enter(dl, { from: "fade" });
  };
  side.addEventListener("keydown", (e) => {
    const at = picked ? rows.findIndex((r) => r.node === picked!.node) : -1, now = rows[at];
    let to: Row | undefined;
    if (e.key === "ArrowDown") to = rows[Math.min(at + 1, rows.length - 1)]; else if (e.key === "ArrowUp") to = rows[Math.max(at - 1, 0)];
    else if (e.key === "Home") to = rows[0]; else if (e.key === "End") to = rows.at(-1);
    else if (now && e.key === "ArrowRight") { if (now.node.children.length && !isOpen.has(now.node)) toggle(now, true); else if (now.node.children.length) to = rows[at + 1]; }
    else if (now && e.key === "ArrowLeft") { if (isOpen.has(now.node) && now.node.children.length) toggle(now, false); else to = rows.slice(0, at).reverse().find((r) => r.depth < now.depth); }
    else if (now && (e.key === "Enter" || e.key === " ")) toggle(now);
    else return;
    e.preventDefault();
    if (to) pick(to);
  });
  side.append(all.el);
  return h("div", { class: "view tree" }, side, props);
}

function content(ctx: Ctx, m: RModel, signal: AbortSignal): HTMLElement {
  const refs = contentRefs(m);
  if (!refs.length) return emptyState({ title: "Nothing else in here", text: "This file doesn't point at any other assets." });
  const side = h("div", { class: "side view" });
  side.append(list({ label: "Assets this file uses", items: refs, key: (r) => `${r.prop} ${r.id}`, rowHeight: 72, scroller: side, signal, row: (r) => {
    const pic = h("div", { class: "pic" });
    void thumb(ctx, "assets", r.id, "150x150").then((src) => { if (src) pic.replaceWith(h("img", { class: "pic", alt: "", src })); }, () => {});
    return h("div", { class: "asset" }, pic, h("div", null, h("b", null, r.prop), h("span", { class: "small muted", title: r.path }, r.path), link(r.id)));
  } }).el);
  return side;
}
