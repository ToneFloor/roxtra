// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:186123-186240 (CB: visual editor canvas, hover outline + label on [data-editor-target], click selects, side "Properties" panel, classic list fallback, unsaved-changes guard), 186090-186110 (outline/label overlay)
// Theme creator: built as content/themecreator-ui.js and import()-ed by the Theme packs panel (shared/themePackUi.ts) on the first
// "Create a theme" / "Edit in creator" click, so the options page and the lazy settings tab do not carry it until then.
// Visual mode (theme.creatorMode = "visual"): a preview of a Roblox page; hover outlines a part with its name, click selects it and the
// side panel lists that part's colours and sizes. Classic: the side panel lists every colour. Edits re-draw the preview at once;
// Undo steps back one change. Apply runs the pack through validatePack() and hands it to the panel's own Apply.
import { h } from "./dom";
import { COLOR_TOKENS, SIZE_TOKENS, contrast, validatePack, type ThemePack } from "./themePack";
import * as C from "./themeCreator";

export type CreatorOpts = {
  start: ThemePack | null;
  mode: C.CreatorMode;
  embedded: boolean;
  toast: (msg: string) => void;
  /** Apply a clean pack exactly as the panel's Apply does (storage + toast). */
  apply: (pack: ThemePack) => Promise<boolean>;
  /** Close the creator (the caller removes the element). */
  close: () => void;
};

const CSS = `
.tc{display:grid;gap:10px;padding:12px;border:1px solid var(--line,var(--rx-line));border-radius:var(--rx-r2,8px);background:var(--card,var(--rx-surface-1));animation:rx-fade-in var(--rx-dur-2,180ms) var(--rx-ease,ease) both}
.tc [hidden]{display:none!important}
.tc-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.tc-bar input[type=text]{min-width:0;width:180px}
.tc-bar .tc-sp{flex:1}
.tc-seg{display:inline-flex;border:1px solid var(--line,var(--rx-line));border-radius:var(--rx-pill,999px);overflow:hidden}
.tc-seg button{border:0;background:none;color:inherit;font:inherit;font-size:12.5px;padding:4px 10px;cursor:pointer}
.tc-seg button[aria-pressed=true]{background:var(--fg,var(--rx-text-strong));color:var(--bg,var(--rx-surface-0))}
.tc-work{display:grid;grid-template-columns:minmax(0,1fr) minmax(240px,300px);gap:12px;align-items:start}
.tc{container:theme-editor / inline-size;grid-template-columns:minmax(0,1fr)}
@container theme-editor (max-width:680px){.tc-work{grid-template-columns:minmax(0,1fr)}}
.tc-canvas{position:relative;border-radius:var(--rx-r1,6px);overflow:hidden;border:1px solid var(--line,var(--rx-line));font-size:12.5px;line-height:1.35;user-select:none}
.tc-canvas[data-visual] [data-part]{cursor:pointer;outline:2px solid transparent;outline-offset:-2px;transition:outline-color var(--rx-dur-1,120ms) var(--rx-ease,ease)}
.tc-canvas[data-visual] .tc-hot{outline:2px dashed color-mix(in srgb,currentColor 55%,transparent)}
.tc-canvas[data-visual] .tc-sel{outline:2px solid var(--fg,var(--rx-text-strong))!important}
.tc-label{position:absolute;z-index:2;pointer-events:none;padding:1px 6px;font:600 11px/16px var(--rx-font,system-ui);border-radius:var(--rx-r1,6px);background:var(--fg,var(--rx-text-strong));color:var(--bg,var(--rx-surface-0));white-space:nowrap;opacity:0;transition:opacity var(--rx-dur-1,120ms) var(--rx-ease,ease)}
.tc-label.on{opacity:1}
.tm{display:grid;grid-template-columns:96px 1fr;grid-template-rows:34px auto;min-height:300px}
.tm-top{grid-column:1/3;display:flex;align-items:center;gap:14px;padding:0 12px;font-weight:700}
.tm-top .tm-in{margin-left:auto;width:38%;padding:4px 10px;font-weight:400}
@container theme-editor (max-width:360px){
  .tm-top>span:nth-child(2),.tm-top>span:nth-child(3){display:none}
  .tm{grid-template-columns:72px minmax(0,1fr)}
  .tm .tm-side,.tm .tm-main{padding:6px}
  .tm .tm-side span{display:grid;gap:3px}
  .tm .tm-cards{grid-template-columns:1fr}
  .tm .tm-card{grid-template-columns:36px 1fr}
  .tm .tm-card i{grid-row:span 2}
  .tc-seg button{padding-inline:4px}
}
.tm-side{display:grid;gap:8px;align-content:start;padding:10px}
.tm-main{display:grid;gap:10px;align-content:start;padding:12px}
.tm-panel{display:grid;gap:4px;padding:10px}
.tm-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.tm-card{display:grid;gap:3px;padding:4px;overflow:hidden}
.tm-card i{display:block;aspect-ratio:16/10;border-radius:inherit;background:color-mix(in srgb,currentColor 14%,transparent)}
.tm-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.tm-row b,.tm-row span.tm-btn{padding:4px 12px;font-weight:600}
.tm-menu{display:grid;gap:2px;padding:6px;box-shadow:0 2px 8px rgba(0,0,0,.18)}
.tm-modal{display:grid;gap:6px;padding:10px;box-shadow:0 2px 10px rgba(0,0,0,.22)}
.tm-chip{padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600}
.tm-ico{display:inline-block;width:14px;height:14px;border-radius:3px;vertical-align:-2px;margin-right:6px}
.tc-side{display:grid;gap:8px;align-content:start;max-height:520px;overflow:auto;padding-right:2px}
.tc-side h4{margin:0;font-size:14px}
.tc-f{display:grid;gap:4px;padding:8px;border:1px solid var(--line,var(--rx-line));border-radius:var(--rx-r1,6px)}
.tc-f>div{display:flex;gap:6px;align-items:center}
.tc-f input[type=color]{width:34px;height:26px;padding:0;border:1px solid var(--line,var(--rx-line));border-radius:var(--rx-r1,6px);background:none;cursor:pointer;flex:none}
.tc-f input[type=text]{flex:1;min-width:0;font:12px ui-monospace,Consolas,monospace}
.tc-f input[type=range]{flex:1}
.tc-f small{color:var(--mut,var(--rx-text-muted));font-size:12px}
.tc-f .tc-k{font:600 12.5px var(--rx-font,system-ui)}
.tc-f .tc-set{font-size:11px;color:var(--mut,var(--rx-text-muted))}
.tc-x{border:0;background:none;color:var(--mut,var(--rx-text-muted));cursor:pointer;font-size:12px;padding:2px 4px}
.tc-warn{color:var(--rx-warn)!important}
.tc-hist{font-size:12.5px;color:var(--mut,var(--rx-text-muted))}
`;

type State = { pack: ThemePack; view: C.PreviewMode; sel: string | null; hist: C.History };

export function openCreator(o: CreatorOpts): HTMLElement {
  let start = o.start ? C.clonePack(o.start) : C.blankPack();
  const st: State = { pack: C.clonePack(start), view: start.mode === "dark" ? "dark" : "light", sel: o.mode === "visual" ? "page" : null, hist: C.newHistory() };
  const visual = o.mode === "visual";

  const name = h("input", { type: "text", "aria-label": "Theme name", maxlength: 60, value: st.pack.name }) as HTMLInputElement;
  const modeSeg = h("div", { class: "tc-seg", role: "group", "aria-label": "Theme works in" });
  const viewSeg = h("div", { class: "tc-seg tc-view", role: "group", "aria-label": "Preview" });
  const undoBtn = h("button", { type: "button", class: "btn", disabled: true }, "Undo") as HTMLButtonElement;
  const hist = h("span", { class: "tc-hist", role: "status", "aria-live": "polite" });
  const canvas = h("div", { class: "tc-canvas", "data-visual": visual ? "" : null, "aria-label": "Theme preview" });
  const label = h("span", { class: "tc-label", "aria-hidden": "true" });
  const side = h("section", { class: "tc-side", "aria-label": "Properties" });
  const closeBtn = h("button", { type: "button", class: "btn" }, "Close") as HTMLButtonElement;
  const notes = h("ul", { class: "tp-notes", hidden: true });

  // ───── preview (inline colours from the pack; no pack CSS runs here) ─────
  function draw() {
    const m = C.previewModeFor(st.pack, st.view);
    const v = (k: string) => C.colorOf(st.pack, m, k);
    const r = st.pack.sizes.radius != null ? `${st.pack.sizes.radius}px` : "8px";
    const rs = st.pack.sizes.radiusSmall != null ? `${st.pack.sizes.radiusSmall}px` : "4px";
    const card = v("card") && v("card") !== "transparent" ? v("card") : "";
    const P = (part: string, attrs: Record<string, unknown>, ...kids: (Node | string | null)[]) =>
      h("div", { ...attrs, "data-part": part, title: visual ? C.PARTS[part].label : null }, ...kids);
    const S = (part: string, attrs: Record<string, unknown>, text: string) => h("span", { ...attrs, "data-part": part, title: visual ? C.PARTS[part].label : null }, text);
    const icon = () => h("i", { class: "tm-ico", style: { background: v("iconColor") || v("textStrong") }, "data-part": "icon" });
    const tm = P("page", { class: "tm", style: { background: v("background"), color: v("textStrong") } },
      P("topBar", { class: "tm-top", style: { background: v("topBar"), color: v("topBarText") } },
        h("span", null, "Charts"), h("span", null, "Marketplace"), h("span", null, "Create"),
        S("input", { class: "tm-in", style: { background: v("input"), color: v("inputText") || v("textMuted"), border: `1px solid ${v("inputBorder")}`, borderRadius: r } }, "Search")),
      P("sidebar", { class: "tm-side", style: { background: v("sidebar") || v("surfaceInset"), color: v("sidebarText") } },
        ...["Home", "Profile", "Friends", "Avatar"].map((x) => h("span", null, icon(), x))),
      h("div", { class: "tm-main" },
        P("panel", { class: "tm-panel", style: { background: v("surface"), border: `1px solid ${v("border")}`, borderRadius: r } },
          S("heading", { style: { fontWeight: "700", fontSize: "15px", color: v("textStrong") } }, "Continue"),
          S("body", { style: { color: v("text") } }, "Body text on a panel: descriptions and paragraphs."),
          h("div", { class: "tm-row" },
            S("muted", { style: { color: v("textMuted") } }, "Muted · 2 days ago"),
            S("link", { style: { color: v("link") } }, "See All"))),
        h("div", { class: "tm-cards" }, ...["Obby", "Tycoon", "Racing"].map((g) =>
          P("card", { class: "tm-card", style: { background: card, borderRadius: r, border: card ? `1px solid ${v("border")}` : "1px solid transparent", color: v("textStrong") } },
            h("i", null), h("b", { style: { fontSize: "12px" } }, g), h("span", { style: { color: v("textMuted"), fontSize: "11px" } }, "92% · 1.2K playing")))),
        h("div", { class: "tm-row" },
          S("primary", { class: "tm-btn", style: { background: v("accent"), color: v("accentText"), borderRadius: r } }, "Play"),
          S("button", { class: "tm-btn", style: { background: v("button"), color: v("buttonText"), borderRadius: rs } }, "Follow"),
          P("status", { class: "tm-row", style: {} },
            h("span", { class: "tm-chip", style: { color: v("success"), border: `1px solid ${v("success")}` } }, "Online"),
            h("span", { class: "tm-chip", style: { color: v("warning"), border: `1px solid ${v("warning")}` } }, "Pending"),
            h("span", { class: "tm-chip", style: { color: v("danger"), border: `1px solid ${v("danger")}` } }, "Error"))),
        h("div", { class: "tm-row", style: { alignItems: "flex-start" } },
          P("menu", { class: "tm-menu", style: { background: v("surfaceRaised"), border: `1px solid ${v("border")}`, borderRadius: r, color: v("textStrong") } },
            h("span", null, "Settings"), h("span", null, "Switch accounts"), h("span", { style: { color: v("textMuted") } }, "Log out")),
          P("modal", { class: "tm-modal", style: { background: v("modal"), borderRadius: r, color: v("textStrong"), flex: "1" } },
            h("b", null, "Leave this experience?"), h("span", { style: { color: v("text") } }, "Your progress is saved.")))));
    canvas.replaceChildren(tm, label);
    if (st.sel) canvas.querySelectorAll(`[data-part="${st.sel}"]`).forEach((e) => e.classList.add("tc-sel"));
  }

  // ───── side panel ─────
  function field(key: string, part: string | null): HTMLElement {
    const m = C.previewModeFor(st.pack, st.view);
    const tok = COLOR_TOKENS[key];
    const cur = C.colorOf(st.pack, m, key);
    const set = C.isSet(st.pack, m, key);
    const pick = h("input", { type: "color", value: C.toHex(cur) || "#808080", "aria-label": `${key} colour` }) as HTMLInputElement;
    const text = h("input", { type: "text", value: set ? cur : "", placeholder: cur || "browser default", spellcheck: false, "aria-label": `${key} value` }) as HTMLInputElement;
    const on = C.TEXT_ON[key];
    const ratio = on ? contrast(cur, C.colorOf(st.pack, m, on), C.colorOf(st.pack, m, "background")) : null;
    const hint = ratio != null ? h("small", { class: ratio < 4.5 ? "tc-warn" : "" }, `${ratio.toFixed(2)}:1 on ${on}${ratio < 4.5 ? " (below 4.5:1)" : ""}`) : null;
    const commit = (val: string | null, side = true) => change(key, part, (p) => C.setColor(p, st.view, key, val), side);
    // while the picker is open only the preview and the text box follow; the panel is rebuilt when it closes (rebuilding would close it)
    pick.addEventListener("input", () => { const c = C.withAlphaOf(pick.value, cur); if (commit(c, false)) text.value = c; });
    pick.addEventListener("change", () => drawSide());
    text.addEventListener("change", () => { if (!commit(text.value)) { text.classList.add("tc-warn"); o.toast(`"${text.value.slice(0, 30)}" is not a colour`); } });
    return h("div", { class: "tc-f", "data-field": key },
      h("div", null, h("span", { class: "tc-k" }, key), h("span", { class: "tc-set" }, set ? "" : "Roblox default"), h("span", { style: { flex: "1" } }),
        set ? h("button", { type: "button", class: "tc-x", title: "Back to Roblox's colour", onclick: () => commit(null) }, "Reset") : null),
      h("small", null, tok.desc), h("div", null, pick, text), hint);
  }
  function size(key: string, part: string | null): HTMLElement {
    const t = SIZE_TOKENS[key];
    const cur = st.pack.sizes[key];
    const step = key === "pageWidth" ? 10 : 1;
    const dflt = key === "radius" ? 8 : key === "radiusSmall" ? 4 : 1040;
    const range = h("input", { type: "range", min: t.min, max: t.max, step, value: cur ?? dflt, "aria-label": key }) as HTMLInputElement;
    const out = h("span", { class: "tc-set" }, cur != null ? `${cur}px` : "Roblox default");
    range.addEventListener("input", () => { if (change(key, part, (p) => C.setSize(p, key, Number(range.value)), false)) out.textContent = `${range.value}px`; });
    range.addEventListener("change", () => drawSide());
    return h("div", { class: "tc-f", "data-field": key },
      h("div", null, h("span", { class: "tc-k" }, key), out, h("span", { style: { flex: "1" } }),
        cur != null ? h("button", { type: "button", class: "tc-x", onclick: () => change(key, part, (p) => C.setSize(p, key, null)) }, "Reset") : null),
      h("small", null, t.desc), h("div", null, range));
  }
  function drawSide() {
    const keep = side.scrollTop;
    const tree = side.getRootNode() as Document | ShadowRoot;
    const focusKey = (tree.activeElement as HTMLElement | null)?.closest?.(".tc-f")?.getAttribute("data-field");
    const focusType = (tree.activeElement as HTMLInputElement | null)?.type;
    if (visual) {
      const part = st.sel ? C.PARTS[st.sel] : null;
      side.replaceChildren(part
        ? h("h4", null, part.label)
        : h("h4", null, "Click a part of the preview"),
      ...(part ? [...part.colors.map((k) => field(k, st.sel)), ...(part.sizes ?? []).map((k) => size(k, st.sel))] : []));
    } else {
      side.replaceChildren(h("h4", null, "All colours"), ...Object.keys(COLOR_TOKENS).map((k) => field(k, C.partOf(k))),
        h("h4", null, "Sizes"), ...Object.keys(SIZE_TOKENS).map((k) => size(k, C.partOf(k))));
    }
    side.scrollTop = keep;
    if (focusKey) (side.querySelector(`[data-field="${focusKey}"] input[type="${focusType}"]`) as HTMLElement | null)?.focus();
  }

  // ───── edits ─────
  function change(key: string, part: string | null, fn: (p: ThemePack) => ThemePack | null, rebuildSide = true): boolean {
    const next = fn(st.pack);
    if (!next) return false;
    st.hist = C.record(st.hist, st.pack, C.stepLabel(key, part, st.pack.mode === "both" && COLOR_TOKENS[key] ? st.view : undefined));
    st.pack = next;
    delete closeBtn.dataset.sure;
    refresh(`Changed ${key}`, rebuildSide);
    return true;
  }
  function refresh(msg?: string, rebuildSide = true) {
    draw(); if (rebuildSide) drawSide(); drawBar();
    undoBtn.disabled = !st.hist.past.length;
    hist.textContent = msg ?? "";
    const pending = C.changes(start, st.pack).length;
    closeBtn.textContent = pending ? "Close without applying" : "Close";
  }
  function drawBar() {
    const modes: [ThemePack["mode"], string][] = [["both", "Light and dark"], ["light", "Light only"], ["dark", "Dark only"]];
    modeSeg.replaceChildren(...modes.map(([m, t]) => h("button", { type: "button", "aria-pressed": String(st.pack.mode === m), onclick: () => {
      if (st.pack.mode === m) return;
      st.hist = C.record(st.hist, st.pack, "Changed mode");
      st.pack = C.setMode(st.pack, m);
      if (m !== "both") st.view = m;
      refresh("Changed mode");
    } }, t)));
    const both = st.pack.mode === "both";
    viewSeg.hidden = !both;
    viewSeg.replaceChildren(...(["light", "dark"] as const).map((m) => h("button", { type: "button", "aria-pressed": String(st.view === m), onclick: () => { st.view = m; refresh(); } }, m === "light" ? "Light" : "Dark")));
  }

  undoBtn.addEventListener("click", () => {
    const u = C.undo(st.hist);
    if (!u) return;
    st.pack = u.pack; st.hist = u.history; name.value = st.pack.name;
    if (st.pack.mode !== "both") st.view = st.pack.mode;
    refresh(`Undid: ${u.label}`);
  });
  name.addEventListener("input", () => {
    const n = C.clonePack(st.pack); n.name = name.value;
    st.hist = C.record(st.hist, st.pack, "Changed name"); st.pack = n;
    undoBtn.disabled = false;
  });

  // ───── visual: hover outline + label, click selects (RoGold CB) ─────
  if (visual) {
    let hot: Element | null = null;
    canvas.addEventListener("mousemove", (e) => {
      const t = (e.target as Element).closest?.("[data-part]");
      if (t === hot) return;
      hot?.classList.remove("tc-hot");
      hot = t;
      if (!t) { label.classList.remove("on"); return; }
      t.classList.add("tc-hot");
      const cr = canvas.getBoundingClientRect(), r = t.getBoundingClientRect();
      label.textContent = C.PARTS[t.getAttribute("data-part")!]?.label ?? "";
      label.style.left = `${Math.max(2, Math.min(r.left - cr.left, cr.width - 120))}px`;
      label.style.top = `${Math.max(2, r.top - cr.top - 18)}px`;
      label.classList.add("on");
    });
    canvas.addEventListener("mouseleave", () => { hot?.classList.remove("tc-hot"); hot = null; label.classList.remove("on"); });
    canvas.addEventListener("click", (e) => {
      const t = (e.target as Element).closest?.("[data-part]");
      st.sel = t?.getAttribute("data-part") ?? null;
      hot = null;
      draw(); drawSide();
    });
  }

  const applyBtn = h("button", { type: "button", class: "pri", onclick: async (e: Event) => {
    if (o.embedded && !e.isTrusted) return;
    const p = C.clonePack(st.pack); p.name = name.value.trim() || "My theme";
    const r = validatePack(p);
    if (!r.pack) { notes.hidden = false; notes.replaceChildren(...r.errors.map((e) => h("li", null, e))); return; }
    const warn = r.warnings.filter((w) => /below the 4.5/.test(w));
    notes.hidden = !warn.length; notes.replaceChildren(...warn.map((w) => h("li", { class: "tp-warn" }, w)));
    if (!await o.apply(r.pack)) return;
    start = C.clonePack(r.pack); // applied = nothing unsaved
    refresh("Applied to Roblox");
  } }, "Apply to Roblox");
  const exportBtn = h("button", { type: "button", class: "btn", onclick: (e: Event) => {
    if (o.embedded && !e.isTrusted) return;
    const p = C.clonePack(st.pack); p.name = name.value.trim() || "My theme";
    const url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }));
    h("a", { href: url, download: "roxtra-theme.json" }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    o.toast("Theme pack saved");
  } }, "Export file");
  closeBtn.addEventListener("click", () => {
    if (C.changes(start, st.pack).length && closeBtn.dataset.sure !== "1") { closeBtn.dataset.sure = "1"; closeBtn.textContent = "Click again to discard changes"; return; }
    o.close();
  });

  const el = h("section", { class: "tc", id: "rx-theme-creator", "aria-label": "Theme creator" },
    h("style", null, CSS),
    h("div", { class: "tc-bar" }, name, modeSeg, viewSeg, h("span", { class: "tc-sp" }), undoBtn, exportBtn, applyBtn, closeBtn),
    h("p", { class: "tp-mut" }, visual ? "Click any part of the preview to change its colours. Changes show at once; nothing reaches Roblox until you press Apply." : "Every colour of the pack, with the preview next to it. Nothing reaches Roblox until you press Apply."),
    h("div", { class: "tc-work" }, canvas, side), hist, notes);
  refresh();
  return el;
}
