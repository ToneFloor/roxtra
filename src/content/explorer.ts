// Explorer / Content window for an item's file (lazy ES module: content/explorer-ui.js, loaded with import() only when
// the Explorer or Content button on an item page is clicked; see btrextras.ts). Read-only: it downloads the file once,
// parses it locally (shared/rbxm.ts) and shows the instance tree or the assets the file points at. Nothing is run,
// changed or uploaded. Feature idea from BTRoblox; the code is ROXTRA's own.
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { icon } from "../shared/icons";
import { thumb } from "../shared/api";
import { assetFileMessage, fetchAssetBytes, isXmlModel, saveBytes } from "../shared/assetfile";
import { contentRefs, parseModel, RbxmError, type RModel, type RNode } from "../shared/rbxm";
import { fileName } from "../shared/itemextras";

const CSS = `
.rx-ex-bg{position:fixed;inset:0;z-index:10050;background:var(--rx-scrim);display:flex;align-items:center;justify-content:center;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-ex{width:min(760px,calc(100% - 24px));max-height:min(640px,86vh);display:flex;flex-direction:column;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:14px/1.4 var(--rx-font);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both;overflow:hidden}
.rx-ex-top{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--rx-line)}
.rx-ex-top h3{flex:1;margin:0;font-size:16px;font-weight:700;color:var(--rx-text-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-ex-tabs{display:flex;gap:4px}
.rx-ex-tabs button,.rx-ex-btn{font:600 13px var(--rx-font);color:var(--rx-text);background:var(--rx-surface-2);border:1px solid var(--rx-line);border-radius:var(--rx-r2);padding:5px 12px;cursor:pointer}
.rx-ex-tabs button[aria-selected="true"]{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
.rx-ex-tabs button:hover,.rx-ex-btn:hover{border-color:var(--rx-line-strong)}
.rx-ex-x{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border:0;border-radius:var(--rx-r2);background:none;color:inherit;cursor:pointer}
.rx-ex-x:hover{background:var(--rx-hover)}
.rx-ex-body{flex:1;min-height:220px;overflow:auto;padding:8px 0}
.rx-ex-split{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);min-height:100%}
.rx-ex-tree{padding:0 8px;border-right:1px solid var(--rx-line);overflow:auto}
.rx-ex-tree ul{list-style:none;margin:0;padding:0 0 0 14px}.rx-ex-tree>ul{padding-left:0}
.rx-ex-row{display:flex;align-items:center;gap:6px;width:100%;text-align:left;border:0;background:none;color:inherit;font:inherit;padding:3px 6px;border-radius:var(--rx-r1);cursor:pointer;min-height:26px}
.rx-ex-row:hover{background:var(--rx-hover)}.rx-ex-row[aria-selected="true"]{background:var(--rx-press);color:var(--rx-text-strong)}
.rx-ex-row .rx-ex-cv{flex:none;width:14px;display:inline-flex;transition:transform var(--rx-dur-1) var(--rx-ease)}
.rx-ex-row[aria-expanded="false"] .rx-ex-cv{transform:rotate(-90deg)}
.rx-ex-row .rx-ex-nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-ex-row .rx-ex-cl{color:var(--rx-text-muted);font-size:12px;flex:none}
.rx-ex-props{padding:4px 16px}
.rx-ex-props dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;margin:0}
.rx-ex-props dt{color:var(--rx-text-muted);font-size:12px;padding-top:1px}
.rx-ex-props dd{margin:0;word-break:break-all}
.rx-ex-props a,.rx-ex-c a{color:var(--rx-link);font-weight:600;text-decoration:underline;text-underline-offset:2px}
.rx-ex-c{display:grid;gap:8px;padding:4px 16px}
.rx-ex-ci{display:flex;align-items:center;gap:12px;padding:8px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}
.rx-ex-ci img,.rx-ex-ci .rx-ex-ph{width:56px;height:56px;flex:none;border-radius:var(--rx-r1);background:var(--rx-surface-3);object-fit:contain}
.rx-ex-ci .rx-ex-meta{min-width:0;flex:1}.rx-ex-ci .rx-ex-meta div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-ex-mut{color:var(--rx-text-muted);font-size:12px}
.rx-ex-msg{padding:32px 16px;text-align:center;color:var(--rx-text-muted)}
.rx-ex-foot{display:flex;align-items:center;gap:8px;padding:10px 16px;border-top:1px solid var(--rx-line)}
.rx-ex-foot .rx-ex-mut{flex:1}
@keyframes rx-ex-spin{to{transform:rotate(360deg)}}
.rx-ex-spin{display:inline-block;width:18px;height:18px;border:2px solid var(--rx-line-strong);border-top-color:var(--rx-text-strong);border-radius:50%;animation:rx-ex-spin .8s linear infinite;vertical-align:middle}
@media (max-width:640px){.rx-ex-split{grid-template-columns:1fr}.rx-ex-tree{border-right:0;border-bottom:1px solid var(--rx-line)}}
`;

export type Mode = "explorer" | "content";
const MAX_SHOWN = 1500; // tree rows built at most (big models stay responsive)

function errorText(e: unknown): string {
  if (e instanceof RbxmError) return e.code === "zstd" ? "This file uses a newer compression that ROXTRA can't read yet. Use Download to open it in Roblox Studio."
    : e.code === "too-big" ? "This file is too large to show here. Use Download to open it in Roblox Studio."
    : "ROXTRA couldn't read this file.";
  return assetFileMessage(e);
}

const assetLink = (id: number) => h("a", { href: `https://create.roblox.com/store/asset/${id}`, target: "_blank", rel: "noopener" }, String(id));

export async function openAssetWindow(o: { id: number; name: string; mode: Mode; version?: number }): Promise<void> {
  injectStyle("rx-ex-style", CSS);
  document.querySelector(".rx-ex-bg")?.remove();
  let mode: Mode = o.mode;
  let model: RModel | null = null, bytes: Uint8Array | null = null, failure = "";
  const prevFocus = document.activeElement as HTMLElement | null;

  const body = h("div", { class: "rx-ex-body" }, h("div", { class: "rx-ex-msg" }, h("span", { class: "rx-ex-spin", "aria-hidden": "true" }), " Loading the file…"));
  const tab = (m: Mode, label: string) => h("button", { type: "button", role: "tab", "aria-selected": String(m === mode), onclick: () => { mode = m; tabs.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-selected", String((i === 0) === (mode === "explorer")))); render(); } }, label);
  const tabs = h("div", { class: "rx-ex-tabs", role: "tablist" }, tab("explorer", "Explorer"), tab("content", "Content"));
  const x = h("button", { type: "button", class: "rx-ex-x", "aria-label": "Close", title: "Close", onclick: () => close() }, icon("close", 16));
  const note = h("span", { class: "rx-ex-mut" }, "");
  const dl = h("button", { type: "button", class: "rx-ex-btn", disabled: true, onclick: () => { if (bytes) saveBytes(bytes, fileName(o.name, o.id, isXmlModel(bytes))); } }, icon("arrow-down", 14), " Download");
  const dlg = h("div", { class: "rx-ex", role: "dialog", "aria-modal": "true", "aria-label": `${o.name}: file` },
    h("div", { class: "rx-ex-top" }, h("h3", { title: o.name }, o.name), tabs, x), body, h("div", { class: "rx-ex-foot" }, note, dl));
  const bg = h("div", { class: "rx-ex-bg", onmousedown: (e: Event) => { if (e.target === bg) close(); } }, dlg);
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  function close() {
    document.removeEventListener("keydown", onKey, true);
    closeAnimated(bg, { remove: true, backdrop: true, done: () => prevFocus?.focus?.() });
  }
  document.addEventListener("keydown", onKey, true);
  document.body.append(bg);
  x.focus();

  function render() {
    if (failure) { body.replaceChildren(h("div", { class: "rx-ex-msg" }, failure)); return; }
    if (!model) return;
    body.replaceChildren(mode === "explorer" ? explorerView(model) : contentView(model));
  }

  try {
    bytes = await fetchAssetBytes(o.id, o.version);
    dl.disabled = false;
    model = parseModel(bytes);
    note.textContent = `${model.count.toLocaleString()} instance${model.count === 1 ? "" : "s"} · ${model.format === "xml" ? "XML" : "binary"} file · ${(bytes.length / 1024).toFixed(1)} KB`;
  } catch (e) { failure = errorText(e); }
  render();
}

function explorerView(m: RModel): HTMLElement {
  const props = h("div", { class: "rx-ex-props" }, h("p", { class: "rx-ex-mut" }, "Select an instance to see its properties."));
  let selected: HTMLElement | null = null, built = 0;
  const show = (n: RNode, row: HTMLElement) => {
    selected?.setAttribute("aria-selected", "false");
    row.setAttribute("aria-selected", "true"); selected = row;
    const dl = h("dl", null, h("dt", null, "Class"), h("dd", null, n.className), h("dt", null, "Name"), h("dd", null, n.name));
    for (const [k, v] of n.props) {
      const id = /(?:rbxassetid:\/\/|[?&]id=|\/asset\/)(\d{1,20})/i.exec(v)?.[1];
      dl.append(h("dt", null, k), h("dd", null, id ? assetLink(Number(id)) : v));
    }
    if (n.children.length) dl.append(h("dt", null, "Children"), h("dd", null, String(n.children.length)));
    props.replaceChildren(dl);
  };
  const item = (n: RNode, depth: number): HTMLElement => {
    built++;
    const kids = n.children.length > 0;
    const open = depth < 2;
    const row = h("button", { type: "button", class: "rx-ex-row", "aria-selected": "false", ...(kids ? { "aria-expanded": String(open) } : {}) },
      h("span", { class: "rx-ex-cv", "aria-hidden": "true" }, kids ? icon("chevron-down", 12) : ""), h("span", { class: "rx-ex-nm" }, n.name), h("span", { class: "rx-ex-cl" }, n.className));
    const li = h("li", { role: "treeitem" }, row);
    let sub: HTMLElement | null = null;
    const build = () => { if (sub || built > MAX_SHOWN) return; sub = h("ul", { role: "group" }, n.children.map((c) => item(c, depth + 1))); li.append(sub); };
    if (kids && open) build();
    row.addEventListener("click", () => {
      show(n, row);
      if (!kids) return;
      const nowOpen = row.getAttribute("aria-expanded") !== "true";
      row.setAttribute("aria-expanded", String(nowOpen));
      if (nowOpen) build();
      if (sub) sub.hidden = !nowOpen;
    });
    return li;
  };
  const tree = h("div", { class: "rx-ex-tree" }, h("ul", { role: "tree", "aria-label": "Instances" }, m.roots.map((r) => item(r, 0))));
  if (!m.roots.length) tree.replaceChildren(h("p", { class: "rx-ex-msg" }, "This file has no instances."));
  return h("div", { class: "rx-ex-split" }, tree, props);
}

function contentView(m: RModel): HTMLElement {
  const refs = contentRefs(m);
  if (!refs.length) return h("div", { class: "rx-ex-msg" }, "This file doesn't point at any other assets.");
  return h("div", { class: "rx-ex-c" }, refs.map((r) => {
    const pic = h("div", { class: "rx-ex-ph" });
    void thumb("assets", r.id, "150x150").then((u) => { if (u) pic.replaceWith(h("img", { src: u, alt: "", loading: "lazy" })); });
    return h("div", { class: "rx-ex-ci" }, pic, h("div", { class: "rx-ex-meta" },
      h("div", null, h("b", null, r.prop), " ", h("span", { class: "rx-ex-mut" }, r.path)), h("div", null, "Asset ", assetLink(r.id))));
  }));
}

/** Content references of a model file (the item page Texture / Mesh buttons use this for binary .rbxm files). */
export function refsOf(bytes: Uint8Array): { prop: string; id: number; path: string }[] {
  return contentRefs(parseModel(bytes));
}
