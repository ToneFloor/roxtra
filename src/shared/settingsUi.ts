// The settings UI, shared by the extension options page (standalone) and the ROXTRA tab inside Roblox's own settings
// page (embedded). One render path: both modes build the same rows from the registry; embedded mode prefixes its
// class names with "rxs-" (so nothing collides with Roblox's CSS), adds Roblox's own classes for typography, buttons
// and sections, and builds its own toolbar, dialog and toast (the options page ships those in options.html).
import { DEFAULTS, GROUPS, OPTIONS, loadSettings, resetSettings, saveSettings, watchSettings, type Opt, type Settings } from "./settings";
import { h, injectStyle } from "./dom";
import { PRESET_INFO, HEADLINES, enableChain, presetPatch, type PresetName } from "./presets";
import { blockingParent, haystack, highlightRanges, isActive, isChanged, matches, orderGroup, splitDesc, tokens } from "./optionsearch";
import { CSS_ID, planImport } from "./settingsImport";
import { EMBED_CSS, EMBED_CSS_ID } from "./settingsUiCss";

// ───────── icons (drawn here, 24x24, stroke only) ─────────
const ICONS: Record<string, string> = {
  Avatar: `<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>`,
  Games: `<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r=".6"/><circle cx="18" cy="14" r=".6"/>`,
  Items: `<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>`,
  "Roblox Plus": `<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>`,
  Trading: `<path d="M4 8h14l-3-3M20 16H6l3 3"/>`,
  Spending: `<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.1 0-2-.5-2.5-1.5M12 6v2M12 16v2"/>`,
  Friends: `<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M18 14.2c2.2.3 3.5 2 3.5 4.3"/>`,
  Notifications: `<path d="M6 17v-6a6 6 0 1 1 12 0v6l1.5 2h-15L6 17z"/><path d="M10 21h4"/>`,
  Home: `<path d="M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6"/>`,
  Groups: `<circle cx="12" cy="7" r="3"/><circle cx="5.5" cy="10" r="2.3"/><circle cx="18.5" cy="10" r="2.3"/><path d="M7 20c0-3 2.2-5 5-5s5 2 5 5M1.5 18c0-2.2 1.7-3.8 4-3.8M22.5 18c0-2.2-1.7-3.8-4-3.8"/>`,
  Profiles: `<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2"/><path d="M6 16.5c.5-1.5 1.7-2.2 3-2.2s2.5.7 3 2.2M14.5 10h4M14.5 13.5h3"/>`,
  Search: `<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>`,
  Appearance: `<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.2-1.6-1.2-2.8 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="8" cy="11" r=".6"/><circle cx="12" cy="7.5" r=".6"/><circle cx="16" cy="10" r=".6"/>`,
  Layout: `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M9 11h12"/>`,
  Performance: `<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>`,
  Cleanup: `<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>`,
  Privacy: `<path d="M12 3l8 3v6c0 4.5-3.2 8.2-8 9-4.8-.8-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/>`,
  Advanced: `<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>`,
  About: `<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>`,
  chev: `<path d="M6 9l6 6 6-6"/>`,
  warn: `<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18v.5"/>`,
  bg: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
};
const svg = (name: string, cls = ""): SVGElement => {
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" class="${cls}">${ICONS[name] ?? ICONS.Advanced}</svg>`;
  return t.content.firstElementChild as SVGElement;
};

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Row = { o: Opt; el: HTMLElement; hay: string; lbl: HTMLElement; short: HTMLElement; more: HTMLDetailsElement | null; moreP: HTMLElement | null; restText: string; ctl: Control; out: HTMLElement | null; hint: HTMLElement | null; autoOpen: boolean; group: Grp; hl: boolean };
type Grp = { name: string; section: HTMLElement; toggle: HTMLButtonElement; body: HTMLElement; count: HTMLElement; reset: HTMLButtonElement; nav: HTMLAnchorElement | null; navCount: HTMLElement | null; rows: Row[] };

/** The elements the UI drives: found in options.html (standalone) or built by this module (embedded). */
type Chrome = {
  root: HTMLElement; nav: HTMLElement | null; shell: HTMLElement | null; status: HTMLElement; q: HTMLInputElement; changed: HTMLInputElement;
  reset: HTMLElement; exportBtn: HTMLElement; importBtn: HTMLElement; file: HTMLInputElement; dlg: HTMLDialogElement; dlgBody: HTMLElement; dlgCss: HTMLButtonElement;
  toast: HTMLElement; recBtn: HTMLElement; minBtn: HTMLElement;
};

export type SettingsUi = { destroy(): void };

const COLLAPSE_KEY = "roxtra.options.collapsed";
const WELCOME_KEY = "roxtra.welcomeSeen";

/**
 * Render the settings UI. Standalone: `container` is the options page body (elements are found by id).
 * Embedded: `container` is an empty element on roblox.com that the UI fills.
 * Resolves once the groups are built and the saved values are shown.
 */
export async function mountSettingsUi(container: HTMLElement, opts: { embedded: boolean }): Promise<SettingsUi> {
  const embedded = opts.embedded;
  const P = embedded ? "rxs-" : "";
  /** Class names: "row stack" -> "rxs-row rxs-stack" when embedded. */
  const k = (names: string) => (embedded ? names.split(" ").map((n) => P + n).join(" ") : names);
  /** Roblox's own button classes in embedded mode (the options page styles its buttons itself). */
  const btnCls = (own: string, pri = false) => (embedded ? `${k(own)} ${pri ? "btn-primary-md" : "btn-control-md"}`.trim() : own);
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ───────── toolbar, dialog and toast ─────────
  function buildChrome(): Chrome {
    injectStyle(EMBED_CSS_ID, EMBED_CSS);
    const b = (id: string, label: string, title: string, pri = false) => h("button", { id, type: "button", class: btnCls("btn", pri), title }, label);
    const exportBtn = b("rxs-export", "Export", "Save all your settings to a file");
    const importBtn = b("rxs-import", "Import", "Load settings from a file you exported before");
    const reset = b("rxs-reset", "Reset", "Put every setting back to how it came");
    const file = h("input", { id: "rxs-file", type: "file", accept: "application/json", hidden: true }) as HTMLInputElement;
    const q = h("input", { id: "rxs-q", type: "search", class: "form-control input-field", placeholder: "Search all settings", "aria-label": "Search ROXTRA settings", autocomplete: "off", spellcheck: "false" }) as HTMLInputElement;
    const changed = h("input", { id: "rxs-changed", type: "checkbox" }) as HTMLInputElement;
    const recBtn = b("rxs-preset-recommended", "Recommended setup", "Everyday features on. Anything that acts on your account or runs in the background stays off.", true);
    const minBtn = b("rxs-preset-minimal", "Minimal", "Only hover previews, Power Search, no ads and faster pages.");
    const status = h("span", { id: "rxs-status", class: k("status text-body-medium"), role: "status", "aria-live": "polite" });
    const root = h("div", { id: "rxs-root", class: k("root") });
    const dlgBody = h("div", { id: "rxs-imp-body" });
    const dlgCss = h("button", { id: "rxs-imp-css", type: "button", class: btnCls("btn", true), hidden: true }, "Apply this custom CSS") as HTMLButtonElement;
    const dlg = h("dialog", { id: "rxs-imp", class: k("dlg"), "aria-labelledby": "rxs-imp-title" },
      h("form", { method: "dialog" }, h("h2", { id: "rxs-imp-title", class: "text-title-large" }, "Import finished"), dlgBody,
        h("div", { class: k("dlg-actions") }, dlgCss, h("button", { id: "rxs-imp-close", class: btnCls("btn", true), value: "close" }, "Close")))) as HTMLDialogElement;
    const toast = h("div", { class: k("toast"), role: "status", "aria-live": "polite" });
    container.classList.add("rxs");
    container.replaceChildren(
      h("div", { class: "setting-section " + k("top") },
        h("div", null, h("h2", { class: "text-title-large" }, "ROXTRA settings"), h("p", { class: "text-body-medium" }, "Private build. Everything is stored on this device. These are the same settings as the Roxtra toolbar page.")),
        h("div", { class: k("actions") }, exportBtn, importBtn, reset, file)),
      h("div", { class: "setting-section " + k("bar"), role: "search" },
        h("label", { class: k("search") }, q),
        h("label", { class: k("chk") + " text-body-medium" }, changed, h("span", null, "Only show changed")),
        h("div", { class: k("presets"), role: "group", "aria-label": "Presets" }, recBtn, minBtn), status),
      root, dlg, toast);
    return { root, nav: null, shell: null, status, q, changed, reset, exportBtn, importBtn, file, dlg, dlgBody, dlgCss, toast, recBtn, minBtn };
  }
  function findChrome(): Chrome {
    const $ = <T extends HTMLElement>(id: string) => container.querySelector<T>("#" + id)!;
    return { root: $("root"), nav: $("nav"), shell: $("shell"), status: $("status"), q: $("q"), changed: $("changed"), reset: $("reset"), exportBtn: $("export"), importBtn: $("import"),
      file: $("file"), dlg: $("imp"), dlgBody: $("imp-body"), dlgCss: $("imp-css"), toast: $("toast"), recBtn: $("preset-recommended"), minBtn: $("preset-minimal") };
  }
  const C = embedded ? buildChrome() : findChrome();
  const { root, nav, status: statusEl, q: qEl, changed: changedEl, toast: toastEl, dlg, dlgBody, dlgCss, file } = C;

  // ───────── state ─────────
  const byId = new Map(OPTIONS.map((o) => [o.id, o]));
  const rows = new Map<string, Row>();
  const groups: Grp[] = [];
  let cur: Settings = { ...DEFAULTS };
  let welcomeEl: HTMLElement | null = null;
  let welcomeBtns: { id: string; btn: HTMLButtonElement }[] = [];
  let disposed = false;
  const cleanups: (() => void)[] = [];
  const listen = <E extends EventTarget>(t: E, type: string, fn: (e: Event) => void, o?: AddEventListenerOptions) => { t.addEventListener(type, fn, o); cleanups.push(() => t.removeEventListener(type, fn, o)); };

  // ───────── toast ─────────
  let toastT = 0;
  function toast(msg: string, action?: { label: string; run: () => void }) {
    toastEl.replaceChildren(h("span", null, msg));
    toastEl.classList.toggle(k("act"), !!action);
    if (action) toastEl.append(h("button", { type: "button", class: embedded ? btnCls("btn") : "", onclick: () => { toastEl.classList.remove(k("on"), k("act")); action.run(); } }, action.label));
    toastEl.classList.add(k("on"));
    clearTimeout(toastT); toastT = window.setTimeout(() => toastEl.classList.remove(k("on"), k("act")), action ? 8000 : 1400);
  }

  // ───────── saving: one queue so rapid changes never overwrite each other ─────────
  let queue: Promise<unknown> = Promise.resolve();
  const persist = (patch: Settings) => (queue = queue.then(() => saveSettings(patch)).catch(() => toast("Could not save")));

  /** Apply a change to every open view and save it. */
  function commit(patch: Settings, o: { filter?: boolean } = {}) {
    Object.assign(cur, patch);
    void persist(patch);
    syncAll();
    if (o.filter !== false) filter();
  }
  const set = (id: string, v: boolean | string | number) => { cur[id] = v; void persist({ [id]: v }); syncAll(); toast("Saved"); };

  // ───────── building the page (once) ─────────
  function control(o: Opt, labelId: string): { ctl: Control; wrap: HTMLElement; out: HTMLElement | null } {
    const v = cur[o.id];
    const fc = embedded ? "form-control input-field" : "";
    switch (o.type) {
      case "toggle": {
        const i = h("input", { type: "checkbox", role: "switch", "aria-labelledby": labelId, onchange: () => set(o.id, i.checked) });
        return { ctl: i, wrap: h("label", { class: k("sw") }, i, h("i")), out: null };
      }
      case "select": {
        const s = h("select", { class: fc, "aria-labelledby": labelId, onchange: () => set(o.id, s.value) },
          o.choices!.map((c) => h("option", { value: c.value }, c.label)));
        return { ctl: s, wrap: s, out: null };
      }
      case "color": {
        const c = h("input", { type: "color", "aria-labelledby": labelId, oninput: () => set(o.id, c.value) });
        return { ctl: c, wrap: c, out: null };
      }
      case "range": {
        const out = h("span", { class: k("val") }, String(v));
        const r = h("input", { type: "range", min: o.min, max: o.max, step: o.step, "aria-labelledby": labelId,
          oninput: () => { out.textContent = r.value; }, onchange: () => set(o.id, Number(r.value)) });
        return { ctl: r, wrap: h("span", { class: k("rng") }, r, out), out };
      }
      case "textarea": {
        let t = 0;
        const ta = h("textarea", { class: fc, spellcheck: false, placeholder: "/* your css */", "aria-labelledby": labelId,
          oninput: () => { clearTimeout(t); t = window.setTimeout(() => set(o.id, ta.value), 500); } });
        return { ctl: ta, wrap: ta, out: null };
      }
    }
  }

  function buildRow(o: Opt, depth: number, g: Grp): Row {
    const lid = "l-" + o.id, sid = "s-" + o.id;
    const { ctl, wrap, out } = control(o, lid);
    const { short, rest } = splitDesc(o.desc);
    const tb = embedded ? " text-body-medium" : "";
    const lbl = h("span", { class: k("lbl") + tb, id: lid }, o.label);
    const badges: HTMLElement[] = [];
    if (o.risk === "acts-on-account") badges.push(h("span", { class: k("badge risk") }, svg("warn"), "Acts on your account: asks before doing anything"));
    if (o.risk === "background") badges.push(h("span", { class: k("badge bgd") }, svg("bg"), "Runs in the background"));
    const shortEl = h("div", { class: k("short") + tb, id: sid }, short);
    let more: HTMLDetailsElement | null = null, moreP: HTMLElement | null = null;
    if (rest) { moreP = h("p", { class: tb.trim() }, rest); more = h("details", { class: k("more") }, h("summary", null, "More details"), moreP) as HTMLDetailsElement; }
    const metaBits = [o.needs === "login" ? "Needs you to be logged in to Roblox" : "", o.page ? `Works on ${o.page}` : ""].filter(Boolean);
    const hint = o.parent ? h("span", { class: k("sr"), id: "n-" + o.id }) : null;
    const el = h("div", { class: k("row") + (o.type === "textarea" ? " " + k("stack") : "") + (depth ? " " + k("nest") : ""), "data-id": o.id },
      h("span", { class: k("chg"), title: "Changed from the default" }),
      h("div", { class: k("txt") }, h("div", { class: k("ltop") }, lbl, badges), shortEl, more, metaBits.length ? h("div", { class: k("meta") }, metaBits.map((m) => h("span", null, m))) : null, hint),
      h("div", { class: k("ctl") }, wrap));
    if (depth) el.style.setProperty("--d", String(depth));
    if (o.type === "textarea") el.querySelector("." + k("ctl"))!.before(h("div", { class: k("warn") + tb }, "Careful: CSS from other people can hide or move buttons, including the ones that ask you to confirm. Only paste CSS you trust."));
    ctl.setAttribute("aria-describedby", sid);
    return { o, el, hay: haystack(o), lbl, short: shortEl, more, moreP, restText: rest, ctl, out, hint, autoOpen: false, group: g, hl: false };
  }

  // The options page remembers collapsed groups; inside Roblox every group starts collapsed (the list is long).
  const loadCollapsed = (): Set<string> => {
    try {
      const raw = localStorage.getItem(COLLAPSE_KEY + (embedded ? ".rb" : ""));
      if (raw == null && embedded) return new Set([...GROUPS, ...OPTIONS.map((o) => o.group)]);
      return new Set(JSON.parse(raw ?? "[]"));
    } catch { return new Set(); }
  };
  const collapsed = loadCollapsed();
  const saveCollapsed = () => { try { localStorage.setItem(COLLAPSE_KEY + (embedded ? ".rb" : ""), JSON.stringify([...collapsed])); } catch { /* storage blocked: fine */ } };

  function setOpen(g: Grp, open: boolean) {
    g.toggle.setAttribute("aria-expanded", String(open));
    g.body.hidden = !open;
  }
  const searching = () => tokens(qEl.value).length > 0;

  function buildGroup(name: string): Grp | null {
    const gopts = OPTIONS.filter((o) => o.group === name);
    if (!gopts.length) return null;
    const sid = "g-" + name.replace(/\s+/g, "-");
    const toggle = h("button", { type: "button", class: k("gtoggle"), "aria-expanded": "true", "aria-controls": "gb-" + sid }) as HTMLButtonElement;
    const count = h("span", { class: k("gc") }, String(gopts.length));
    toggle.append(svg(name, k("gi")), h("span", null, name), count, svg("chev", k("chev")));
    const reset = h("button", { type: "button", class: btnCls("gres"), "aria-label": `Reset the ${name} group to its defaults`, title: "Put every setting in this group back to its default" }, "Reset group") as HTMLButtonElement;
    const inner = h("div", { class: k("gin") }); // the one grid item of the body: the open/close animation (grid-template-rows 0fr to 1fr) clips it
    const body = h("div", { class: k("gbody"), id: "gb-" + sid }, inner);
    const section = h("section", { class: (embedded ? "setting-section " : "") + k("grp"), id: (embedded ? P : "") + sid, "data-group": name }, h("div", { class: k("gh") }, h("h2", { class: embedded ? "text-title-large" : "" }, toggle), reset), body);
    let navA: HTMLAnchorElement | null = null, navCount: HTMLElement | null = null;
    if (nav) {
      navCount = h("span", { class: "ct" }, String(gopts.length));
      navA = h("a", { class: "nv", href: "#" + sid }, svg(name), h("span", { class: "nm" }, name), navCount) as HTMLAnchorElement;
    }
    const g: Grp = { name, section, toggle, body, count, reset, nav: navA, navCount, rows: [] };
    for (const { opt, depth } of orderGroup(gopts)) {
      const r = buildRow(opt, depth, g);
      g.rows.push(r); rows.set(opt.id, r); inner.append(r.el);
    }
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      setOpen(g, open); if (open) collapsed.delete(name); else collapsed.add(name); saveCollapsed();
    });
    reset.addEventListener("click", () => resetGroup(g));
    navA?.addEventListener("click", (e) => { e.preventDefault(); goTo(g); });
    if (collapsed.has(name)) setOpen(g, false);
    return g;
  }

  function goTo(g: Grp) {
    if (g.toggle.getAttribute("aria-expanded") !== "true") { setOpen(g, true); collapsed.delete(g.name); saveCollapsed(); }
    g.section.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" });
    g.toggle.focus({ preventScroll: true });
    if (!embedded) history.replaceState(null, "", "#" + g.section.id); // inside Roblox the hash belongs to Roblox's router
  }

  function resetGroup(g: Grp) {
    const patch: Settings = {}, undo: Settings = {};
    for (const r of g.rows) if (isChanged(r.o, cur)) { patch[r.o.id] = r.o.default; undo[r.o.id] = cur[r.o.id]; }
    const n = Object.keys(patch).length;
    if (!n) return;
    commit(patch);
    toast(`${g.name}: ${n} setting${n === 1 ? "" : "s"} reset`, { label: "Undo", run: () => commit(undo) });
  }

  // ───────── showing current values ─────────
  let lastChanged = 0, lastShown = OPTIONS.length;
  function syncAll() {
    let changed = 0;
    for (const g of groups) {
      let gc = 0;
      for (const r of g.rows) {
        const o = r.o, v = cur[o.id] ?? o.default;
        const active = isActive(o, cur, byId);
        const focused = document.activeElement === r.ctl;
        if (o.type === "toggle") (r.ctl as HTMLInputElement).checked = v === true;
        else if (!(focused && (o.type === "textarea" || o.type === "range"))) { (r.ctl as HTMLInputElement).value = String(v); if (r.out) r.out.textContent = String(v); }
        r.ctl.disabled = !active;
        r.el.classList.toggle(k("off"), !active);
        const ch = isChanged(o, cur);
        r.el.classList.toggle(k("changed"), ch);
        if (ch) gc++;
        if (r.hint) {
          const b = active ? undefined : blockingParent(o, cur, byId);
          r.hint.textContent = b ? "Unavailable: the option above it is turned off." : "";
          const d = ["s-" + o.id, b ? "n-" + o.id : ""].filter(Boolean).join(" ");
          r.ctl.setAttribute("aria-describedby", d);
          r.el.title = b ? `Turn on "${b.label}" first` : "";
        }
      }
      g.reset.disabled = gc === 0;
      changed += gc;
    }
    for (const w of welcomeBtns) {
      const on = cur[w.id] === true;
      w.btn.textContent = on ? "On ✓" : "Turn on";
      w.btn.classList.toggle(k("on"), on); w.btn.disabled = on;
    }
    lastChanged = changed;
    updateStatus();
  }
  function updateStatus() {
    const filtering = searching() || changedEl.checked;
    statusEl.textContent = filtering
      ? `Showing ${lastShown} of ${OPTIONS.length} settings`
      : `${OPTIONS.length} settings · ${lastChanged} changed`;
  }

  // ───────── search + filter ─────────
  function renderHL(el: HTMLElement, text: string, q: string, on: boolean) {
    if (!on) { el.textContent = text; return; }
    const ranges = highlightRanges(text, q);
    if (!ranges.length) { el.textContent = text; return; }
    const parts: (string | HTMLElement)[] = []; let at = 0;
    for (const [a, b] of ranges) { if (a > at) parts.push(text.slice(at, a)); parts.push(h("mark", null, text.slice(a, b))); at = b; }
    if (at < text.length) parts.push(text.slice(at));
    el.replaceChildren(...parts.map((p) => (typeof p === "string" ? document.createTextNode(p) : p)));
  }

  const emptyEl = h("div", { class: k("empty"), hidden: true });
  function filter() {
    const q = qEl.value, toks = tokens(q), onlyChanged = changedEl.checked, filtering = toks.length > 0 || onlyChanged;
    const vis = new Set<string>();
    for (const g of groups) for (const r of g.rows) if (matches(r.hay, q) && (!onlyChanged || isChanged(r.o, cur))) vis.add(r.o.id);
    const ctx = new Set<string>();
    for (const id of vis) for (let p = byId.get(id)?.parent, n = 0; p && n < 8; p = byId.get(p)?.parent, n++) if (!vis.has(p) && rows.has(p)) ctx.add(p);
    let total = 0;
    for (const g of groups) {
      let n = 0;
      for (const r of g.rows) {
        const show = vis.has(r.o.id), isCtx = !show && ctx.has(r.o.id);
        r.el.hidden = !(show || isCtx || !filtering);
        r.el.classList.toggle(k("ctx"), isCtx);
        const hl = show && toks.length > 0;
        if (hl || r.hl) {
          renderHL(r.lbl, r.o.label, q, hl);
          const sp = splitDesc(r.o.desc);
          renderHL(r.short, sp.short, q, hl);
          if (r.moreP) {
            renderHL(r.moreP, r.restText, q, hl);
            const hit = hl && highlightRanges(r.restText, q).length > 0 && !highlightRanges(sp.short, q).length;
            if (hit && !r.more!.open) { r.more!.open = true; r.autoOpen = true; }
            else if (!hit && r.autoOpen) { r.more!.open = false; r.autoOpen = false; }
          }
          r.hl = hl;
        }
        if (show) n++;
      }
      total += n;
      g.section.hidden = filtering && n === 0;
      if (g.nav) g.nav.hidden = filtering && n === 0;
      const shown = filtering ? n : g.rows.length;
      g.count.textContent = String(shown); if (g.navCount) g.navCount.textContent = String(shown);
      // while searching, every group with a hit opens (the saved collapsed state is untouched)
      g.body.hidden = toks.length > 0 ? false : collapsed.has(g.name);
      g.toggle.setAttribute("aria-expanded", String(!g.body.hidden));
    }
    lastShown = filtering ? total : OPTIONS.length;
    const none = filtering && total === 0;
    emptyEl.hidden = !none;
    if (none) {
      emptyEl.replaceChildren(
        h("b", null, toks.length ? `No settings match “${q.trim()}”` : "Nothing has been changed yet"),
        h("p", null, toks.length ? "Try a shorter or different word, like “trade”, “server” or “dark”." : "Every setting is still at its default."),
        h("button", { type: "button", class: btnCls("pri", true), onclick: () => { qEl.value = ""; changedEl.checked = false; filter(); qEl.focus(); } }, toks.length ? "Clear search" : "Show all settings"));
    }
    updateStatus();
  }
  let raf = 0;
  const scheduleFilter = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(filter); };

  // ───────── presets and the welcome card ─────────
  function applyPreset(name: PresetName) {
    const patch = presetPatch(OPTIONS, name, cur);
    const ids = Object.keys(patch), n = ids.length;
    if (!n) { toast(`${PRESET_INFO[name].title}: already set`); return; }
    const undo: Settings = {}; for (const id of ids) undo[id] = cur[id];
    commit(patch);
    toast(`${PRESET_INFO[name].title}: ${n} setting${n === 1 ? "" : "s"} changed`, { label: "Undo", run: () => commit(undo) });
  }

  function buildWelcome(): HTMLElement {
    welcomeBtns = [];
    const tiles = HEADLINES.map((hl) => {
      const btn = h("button", { type: "button", class: embedded ? btnCls("btn") : "", "aria-label": `Turn on ${hl.title}`, onclick: () => {
        const patch: Settings = {}; for (const id of enableChain(OPTIONS, hl.id)) patch[id] = true;
        commit(patch); toast(`${hl.title} is on`);
      } }, "Turn on") as HTMLButtonElement;
      welcomeBtns.push({ id: hl.id, btn });
      return h("div", { class: k("tile") }, h("b", null, hl.title), h("span", { class: embedded ? "text-body-medium" : "" }, hl.blurb), btn);
    });
    const wid = P + "welcome";
    return h("section", { class: (embedded ? "setting-section " : "") + k("welcome"), id: wid, "aria-labelledby": wid + "-h" },
      h("h2", { id: wid + "-h", class: embedded ? "text-title-large" : "" }, "Welcome to Roxtra"),
      h("p", { class: embedded ? "text-body-medium" : "" }, "Six things most people want. Turn on the ones you like; you can change everything below at any time."),
      h("div", { class: k("wgrid") }, tiles),
      h("div", { class: k("wact") },
        h("button", { type: "button", class: btnCls("pri", true), onclick: () => applyPreset("recommended") }, "Use the Recommended setup"),
        h("button", { type: "button", class: embedded ? btnCls("btn") : "", onclick: dismissWelcome }, "Got it, hide this"),
        h("span", { class: k("mut") }, "Your settings save the moment you change them.")));
  }
  function dismissWelcome() {
    welcomeEl?.remove(); welcomeEl = null; welcomeBtns = [];
    void chrome.storage.local.set({ [WELCOME_KEY]: true });
  }

  // ───────── about ─────────
  function buildAbout(): HTMLElement {
    const version = chrome.runtime.getManifest().version;
    const tb = embedded ? "text-body-medium" : "";
    return h("section", { class: (embedded ? "setting-section " : "") + k("grp about"), id: embedded ? "rxs-about" : "about" },
      h("h2", { class: embedded ? "text-title-large" : "" }, svg("About"), "About"),
      h("div", { class: k("abody") },
        h("p", { class: tb }, h("b", null, `Roxtra ${version}`), " · Licence: GPL-3.0"),
        h("p", { class: k("mut") + " " + tb }, "Some features are adapted from RoValra (GPL-3.0) by Valra. Roxtra's feature list was informed by studying RoGold's behaviour; no RoGold code is used."),
        h("p", { class: k("mut") + " " + tb }, "Ideas also from BTRoblox and RoSeal (no code). Roxtra is not affiliated with RoValra."),
        h("p", { class: k("priv") + " " + tb }, "Private build: not for distribution"),
        h("div", { class: k("btns") }, h("button", { type: "button", id: "show-welcome", class: embedded ? btnCls("btn") : "", onclick: showWelcome }, "Show the welcome card again"))));
  }
  function showWelcome() {
    if (!welcomeEl) { welcomeEl = buildWelcome(); root.prepend(welcomeEl); syncAll(); }
    void chrome.storage.local.remove(WELCOME_KEY);
    welcomeEl.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" });
  }

  // ───────── header actions ─────────
  listen(C.reset, "click", async () => {
    if (!confirm("Reset all Roxtra settings to defaults?")) return;
    await queue; await resetSettings(); cur = { ...DEFAULTS }; syncAll(); filter(); toast("All settings reset");
  });
  listen(C.exportBtn, "click", () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(cur, null, 2)], { type: "application/json" }));
    const a = h("a", { href: url, download: "roxtra-settings.json" }); a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  listen(C.importBtn, "click", () => file.click());

  let pendingCss: string | null = null;
  listen(dlgCss, "click", () => {
    if (pendingCss == null) return;
    commit({ [CSS_ID]: pendingCss }); pendingCss = null; dlgCss.hidden = true;
    dlgBody.querySelector("." + k("css-box"))?.replaceChildren(h("p", null, "Custom CSS applied."));
  });
  listen(file, "change", async () => {
    const f = file.files?.[0]; file.value = "";
    if (!f) return;
    let data: unknown;
    try { data = JSON.parse(await f.text()); } catch { toast("That is not a settings file"); return; }
    if (!data || typeof data !== "object" || Array.isArray(data)) { toast("That is not a settings file"); return; }
    const plan = planImport(OPTIONS, data, cur);
    commit(plan.apply);
    pendingCss = plan.css;
    const body: (HTMLElement | null)[] = [h("p", null, `${plan.imported} setting${plan.imported === 1 ? "" : "s"} imported.` + (plan.ignored ? ` ${plan.ignored} entr${plan.ignored === 1 ? "y was" : "ies were"} skipped because ${plan.ignored === 1 ? "it was" : "they were"} unknown or not valid.` : ""))];
    if (plan.blocked.length) body.push(h("p", null, `These ${plan.blocked.length} were not turned on because they act on your account or run in the background:`),
      h("ul", null, plan.blocked.map((b) => h("li", null, b.label))), h("p", null, "Turn them on yourself if you want them."));
    if (plan.css) body.push(h("div", { class: k("css-box") },
      h("p", { class: k("warn") }, "This file also contains custom CSS. It has NOT been applied. CSS from someone else can hide or move buttons, including the ones that ask you to confirm."),
      h("textarea", { readonly: true, "aria-label": "Custom CSS from the file (read only)" }, plan.css)));
    dlgBody.replaceChildren(...body.filter((x): x is HTMLElement => !!x));
    const ta = dlgBody.querySelector("textarea"); if (ta) ta.value = plan.css!;
    dlgCss.hidden = !plan.css;
    dlg.showModal();
  });

  listen(C.recBtn, "click", () => applyPreset("recommended"));
  listen(C.minBtn, "click", () => applyPreset("minimal"));
  listen(qEl, "input", scheduleFilter);
  listen(changedEl, "change", filter);
  listen(qEl, "keydown", (e) => { if ((e as KeyboardEvent).key === "Escape" && qEl.value) { qEl.value = ""; filter(); e.stopPropagation(); } });
  if (!embedded) {
    // "/" focuses the search (the options page only: on roblox.com the key belongs to the page)
    listen(document, "keydown", (ev) => {
      const e = ev as KeyboardEvent;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault(); qEl.focus(); qEl.select();
    });
  }

  // ───────── start ─────────
  const [s, seen] = await Promise.all([loadSettings(), chrome.storage.local.get(WELCOME_KEY)]);
  cur = s;
  for (const name of GROUPS) { const g = buildGroup(name); if (g) groups.push(g); }
  // groups the registry uses but GROUPS forgot are still shown
  for (const name of new Set(OPTIONS.map((o) => o.group))) if (!groups.some((g) => g.name === name)) { const g = buildGroup(name); if (g) groups.push(g); }
  const about = buildAbout();
  if (!seen[WELCOME_KEY]) { welcomeEl = buildWelcome(); root.append(welcomeEl); }
  root.append(...groups.map((g) => g.section), emptyEl, about);
  if (nav) nav.append(...groups.map((g) => g.nav!), h("a", { class: "nv sep", href: "#about", onclick: (e: Event) => { e.preventDefault(); about.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" }); } }, svg("About"), h("span", { class: "nm" }, "About")));
  syncAll();
  (C.shell ?? container).classList.add("ready");

  if (!embedded) {
    const hash = decodeURIComponent(location.hash.slice(1));
    const target = groups.find((g) => g.section.id === hash);
    if (target) goTo(target);

    // highlight the group being read
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) { const g = groups.find((x) => x.section === en.target); if (g) (g as Grp & { seen?: boolean }).seen = en.isIntersecting; }
      const first = groups.find((g) => (g as Grp & { seen?: boolean }).seen && !g.section.hidden);
      for (const g of groups) g.nav?.removeAttribute("aria-current");
      first?.nav?.setAttribute("aria-current", "true");
    }, { rootMargin: "-120px 0px -65% 0px" });
    for (const g of groups) io.observe(g.section);
    cleanups.push(() => io.disconnect());
  }

  // changes made elsewhere (another options tab, the other view, a test, a restore) show up here too
  watchSettings((next) => {
    if (disposed) return;
    const same = Object.keys(next).every((key) => next[key] === cur[key]);
    if (same) return;
    cur = next; syncAll(); if (searching() || changedEl.checked) filter();
  });

  return { destroy() { disposed = true; cleanups.forEach((f) => f()); cleanups.length = 0; clearTimeout(toastT); cancelAnimationFrame(raf); } };
}
