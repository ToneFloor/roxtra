// The settings UI, shared by the extension options page (standalone) and the ROXTRA tab inside Roblox's own settings
// page (embedded). One render path: both modes build the same rows from the registry; embedded mode prefixes its
// class names with "rxs-" (so nothing collides with Roblox's CSS), adds Roblox's own classes for typography, buttons
// and sections, and builds its own toolbar, dialog and toast (the options page ships those in options.html).
import { DEFAULTS, GROUPS, OPTIONS, loadSettings, resetSettings, saveSettings, watchSettings, type Opt, type Settings } from "./settings";
import { h, injectStyle } from "./dom";
import { dock } from "./dock";
import { PRESET_INFO, HEADLINES, enableChain, presetPatch, type PresetName } from "./presets";
import { blockingParent, haystack, highlightRanges, isActive, isChanged, matches, orderGroup, splitDesc, tokens } from "./optionsearch";
import { CSS_ID, planImport } from "./settingsImport";
import { FRIEND_DATA_KEY, readFriendData, collectFriendData, mergeFriendData } from "./friendcat";
import { EMBED_CSS, EMBED_CSS_ID } from "./settingsUiCss";
import { GROUP_ICON, emptyArt, icon, logoMark, type IconName } from "./icons";
import { pingWorker } from "./workerPing";
import { themePackPanel } from "./themePackUi";

// ───────── icons: the shared ROXTRA set (icons.ts), one per group ─────────
const svg = (name: string, cls = ""): SVGElement => {
  const n: IconName = name === "chev" ? "chevron-down" : name === "bg" ? "clock" : name === "warn" ? "warn" : GROUP_ICON[name] ?? "sliders";
  const e = icon(n, 18, cls ? { cls } : {});
  e.removeAttribute("width"); e.removeAttribute("height"); e.style.verticalAlign = ""; // sized by the page/embedded CSS, as before
  return e;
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

/** Not offered in the panel inside roblox.com (the options page only): Custom CSS and every option that acts on the account. */
export const embeddedHidden = (o: Opt): boolean => o.id === CSS_ID || o.risk === "acts-on-account";
/** Event types the embedded panel accepts only from real user input. */
export const GUARDED_EVENTS = ["click", "change", "input", "submit", "keydown", "dblclick", "auxclick"] as const;

const COLLAPSE_KEY = "roxtra.options.collapsed";
const WELCOME_KEY = "roxtra.welcomeSeen";

/**
 * Render the settings UI. Standalone: `container` is the options page body (elements are found by id).
 * Embedded: `container` is an empty element on roblox.com that the UI fills.
 * Resolves once the groups are built and the saved values are shown.
 */
export async function mountSettingsUi(container: HTMLElement, opts: { embedded: boolean; q?: string }): Promise<SettingsUi> {
  const embedded = opts.embedded;
  const P = embedded ? "rxs-" : "";
  /** Class names: "row stack" -> "rxs-row rxs-stack" when embedded. */
  const k = (names: string) => (embedded ? names.split(" ").map((n) => P + n).join(" ") : names);
  /** Roblox's own button classes in embedded mode (the options page styles its buttons itself). */
  const btnCls = (own: string, pri = false) => (embedded ? `${k(own)} ${pri ? "btn-primary-md" : "btn-control-md"}`.trim() : own);
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Inside roblox.com a page script shares this DOM. Options that act on the account and Custom CSS are offered on the
   *  options page only (a link points there), so nothing here can switch them on or change the CSS. */
  const offered = embedded ? OPTIONS.filter((o) => !embeddedHidden(o)) : OPTIONS;
  const offeredIds = new Set(offered.map((o) => o.id));
  const onlyOffered = (patch: Settings): Settings => (embedded ? Object.fromEntries(Object.entries(patch).filter(([id]) => offeredIds.has(id))) : patch);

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
    const recBtn = b("rxs-preset-recommended", PRESET_INFO.recommended.title, PRESET_INFO.recommended.blurb, true);
    const minBtn = b("rxs-preset-minimal", PRESET_INFO.minimal.title, PRESET_INFO.minimal.blurb);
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
        h("div", { class: k("brand") }, logoMark(36, k("logo")), h("div", null, h("h2", { class: "text-title-large" }, "ROXTRA settings"), h("p", { class: "text-body-medium" }, "Private build. Everything is stored on this device. These are the same settings as the Roxtra toolbar page."))),
        h("div", { class: k("actions") }, exportBtn, importBtn, reset, file),
        h("p", { id: "rxs-elsewhere", class: k("mut") + " text-body-medium" }, "Options that act on your Roblox account, and Custom CSS, are changed on the ROXTRA options page only. ",
          h("button", { id: "rxs-open-options", type: "button", class: btnCls("btn"), onclick: (e: Event) => { if (e.isTrusted) void chrome.runtime.sendMessage({ type: "rx-open-page", page: "options" }).catch(() => {}); } }, "Open ROXTRA options"))),
      h("div", { class: "setting-section " + k("bar"), role: "search" },
        h("label", { class: k("search") }, q),
        h("label", { class: k("chk") + " text-body-medium" }, changed, h("span", null, "Only show changed")),
        h("div", { class: k("presets"), role: "group", "aria-label": "Presets" }, recBtn, minBtn), status),
      root, dlg, toast);
    dock(toast, "center"); // rises above Roblox's chat when a narrow window puts them on the same line (dock.ts)
    return { root, nav: null, shell: null, status, q, changed, reset, exportBtn, importBtn, file, dlg, dlgBody, dlgCss, toast, recBtn, minBtn };
  }
  function findChrome(): Chrome {
    const $ = <T extends HTMLElement>(id: string) => container.querySelector<T>("#" + id)!;
    return { root: $("root"), nav: $("nav"), shell: $("shell"), status: $("status"), q: $("q"), changed: $("changed"), reset: $("reset"), exportBtn: $("export"), importBtn: $("import"),
      file: $("file"), dlg: $("imp"), dlgBody: $("imp-body"), dlgCss: $("imp-css"), toast: $("toast"), recBtn: $("preset-recommended"), minBtn: $("preset-minimal") };
  }
  const C = embedded ? buildChrome() : findChrome();
  const { root, nav, status: statusEl, q: qEl, changed: changedEl, toast: toastEl, dlg, dlgBody, dlgCss, file } = C;
  const cleanups: (() => void)[] = [];
  const listen = <E extends EventTarget>(t: E, type: string, fn: (e: Event) => void, o?: AddEventListenerOptions) => { t.addEventListener(type, fn, o); cleanups.push(() => t.removeEventListener(type, fn, o)); };

  // ───────── page scripts (embedded) ─────────
  // On roblox.com the page's own scripts share this DOM and can fire click, change or input on any control here. Only events the
  // browser made from real user input (isTrusted) get through: a script-made one is stopped before any handler of the panel runs
  // (capture on the container), and a script-made click is also cancelled, so a switch it "clicked" flips back unsaved.
  // Exception: our own handlers call file.click() to open the file picker; that click is let through (the file it may pick
  // arrives in a trusted change event; files set by a script come with an untrusted one, which is stopped).
  /** Second line of defence in every handler that saves: embedded, only a real user event counts. */
  const real = (e: Event) => !embedded || e.isTrusted;
  if (embedded) for (const type of GUARDED_EVENTS) listen(container, type, (e) => {
    if (e.isTrusted) return;
    const t = e.target as Element | null;
    if (type === "click" && t instanceof HTMLInputElement && t.type === "file") return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, { capture: true });

  // ───────── state ─────────
  const byId = new Map(OPTIONS.map((o) => [o.id, o]));
  const rows = new Map<string, Row>();
  const groups: Grp[] = [];
  let cur: Settings = { ...DEFAULTS };
  let welcomeEl: HTMLElement | null = null;
  let welcomeBtns: { id: string; btn: HTMLButtonElement }[] = [];

  // ───────── toast ─────────
  let toastT = 0;
  function toast(msg: string, action?: { label: string; run: () => void }) {
    toastEl.replaceChildren(h("span", null, msg));
    toastEl.classList.toggle(k("act"), !!action);
    if (action) toastEl.append(h("button", { type: "button", class: embedded ? btnCls("btn") : "", onclick: (e: Event) => { if (!e.isTrusted) return; toastEl.classList.remove(k("on"), k("act")); action.run(); } }, action.label));
    toastEl.classList.add(k("on"));
    clearTimeout(toastT); toastT = window.setTimeout(() => toastEl.classList.remove(k("on"), k("act")), action ? 8000 : 1400);
  }

  // ───────── saving (saveSettings runs one at a time, in order) ─────────
  async function persist(patch: Settings, notify = false) {
    try {
      await saveSettings(patch);
      if (notify) toast("Saved");
    } catch {
      toast("Could not save");
      cur = await loadSettings();
      syncAll(); filter();
    }
  }

  /** Apply a change to every open view and save it. */
  function commit(patch: Settings, o: { filter?: boolean } = {}) {
    Object.assign(cur, patch);
    void persist(patch);
    syncAll();
    if (o.filter !== false) filter();
  }
  const set = (id: string, v: boolean | string | number) => { cur[id] = v; void persist({ [id]: v }, true); syncAll(); };

  // ───────── building the page (once) ─────────
  function control(o: Opt, labelId: string): { ctl: Control; wrap: HTMLElement; out: HTMLElement | null } {
    const v = cur[o.id];
    const fc = embedded ? "form-control input-field" : "";
    switch (o.type) {
      case "toggle": {
        const i = h("input", { type: "checkbox", role: "switch", "aria-labelledby": labelId, onchange: (e: Event) => { if (real(e)) set(o.id, i.checked); else syncAll(); } });
        return { ctl: i, wrap: h("label", { class: k("sw") }, i, h("i")), out: null };
      }
      case "select": {
        const s = h("select", { class: fc, "aria-labelledby": labelId, onchange: (e: Event) => { if (real(e)) set(o.id, s.value); else syncAll(); } },
          o.choices!.map((c) => h("option", { value: c.value }, c.label)));
        return { ctl: s, wrap: s, out: null };
      }
      case "color": {
        const c = h("input", { type: "color", "aria-labelledby": labelId, oninput: (e: Event) => { if (real(e)) set(o.id, c.value); else syncAll(); } });
        return { ctl: c, wrap: c, out: null };
      }
      case "range": {
        const out = h("span", { class: k("val") }, String(v));
        const r = h("input", { type: "range", min: o.min, max: o.max, step: o.step, "aria-labelledby": labelId,
          oninput: (e: Event) => { if (real(e)) out.textContent = r.value; }, onchange: (e: Event) => { if (real(e)) set(o.id, Number(r.value)); else syncAll(); } });
        return { ctl: r, wrap: h("span", { class: k("rng") }, r, out), out };
      }
      case "textarea": {
        let t = 0;
        const flush = () => {
          clearTimeout(t);
          if (ta.value !== cur[o.id]) set(o.id, ta.value);
        };
        cleanups.push(() => clearTimeout(t));
        const ta = h("textarea", { class: fc, spellcheck: false, placeholder: o.id === "adv.customCss" ? "/* your css */" : "One per line, e.g. {time}, {name}! Ready to play?", "aria-labelledby": labelId,
          oninput: (e: Event) => { if (!real(e)) return; clearTimeout(t); t = window.setTimeout(flush, 500); }, onchange: (e: Event) => { if (real(e)) flush(); } });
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
    if (o.risk === "launches") badges.push(h("span", { class: k("badge launch") }, svg("warn"), "Can start Roblox for you"));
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
    if (o.id === "adv.customCss") el.querySelector("." + k("ctl"))!.before(h("div", { class: k("warn") + tb }, "Careful: CSS from other people can hide or move buttons, including the ones that ask you to confirm. Only paste CSS you trust."));
    ctl.setAttribute("aria-describedby", sid);
    return { o, el, hay: haystack(o), lbl, short: shortEl, more, moreP, restText: rest, ctl, out, hint, autoOpen: false, group: g, hl: false };
  }

  // The options page remembers collapsed groups; inside Roblox every group starts collapsed (the list is long).
  const loadCollapsed = (): Set<string> => {
    try {
      const raw = localStorage.getItem(COLLAPSE_KEY + (embedded ? ".rb" : ""));
      if (raw == null && embedded) return new Set([...GROUPS, ...offered.map((o) => o.group)]);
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
    const gopts = offered.filter((o) => o.group === name);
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
    reset.addEventListener("click", (e) => { if (real(e)) resetGroup(g); });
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
  let lastChanged = 0, lastShown = offered.length;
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
      if (on) w.btn.replaceChildren("On ", icon("check", 14)); else w.btn.textContent = "Turn on";
      w.btn.classList.toggle(k("on"), on); w.btn.disabled = on;
    }
    lastChanged = changed;
    updateStatus();
  }
  function updateStatus() {
    const filtering = searching() || changedEl.checked;
    statusEl.textContent = filtering
      ? `Showing ${lastShown} of ${offered.length} settings`
      : `${offered.length} settings · ${lastChanged} changed`;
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
    lastShown = filtering ? total : offered.length;
    const none = filtering && total === 0;
    emptyEl.hidden = !none;
    if (none) {
      emptyEl.replaceChildren(emptyArt("search"),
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
    const patch = onlyOffered(presetPatch(OPTIONS, name, cur));
    const ids = Object.keys(patch), n = ids.length;
    if (!n) { toast(`${PRESET_INFO[name].title}: already set`); return; }
    const undo: Settings = {}; for (const id of ids) undo[id] = cur[id];
    commit(patch);
    toast(`${PRESET_INFO[name].title}: ${n} setting${n === 1 ? "" : "s"} changed`, { label: "Undo", run: () => commit(undo) });
  }

  function buildWelcome(): HTMLElement {
    welcomeBtns = [];
    const tiles = HEADLINES.map((hl) => {
      const btn = h("button", { type: "button", class: embedded ? btnCls("btn") : "", "aria-label": `Turn on ${hl.title}`, onclick: (e: Event) => {
        if (!real(e)) return;
        const patch: Settings = {}; for (const id of enableChain(OPTIONS, hl.id)) patch[id] = true;
        commit(onlyOffered(patch)); toast(`${hl.title} is on`);
      } }, "Turn on") as HTMLButtonElement;
      welcomeBtns.push({ id: hl.id, btn });
      return h("div", { class: k("tile") }, h("b", null, hl.title), h("span", { class: embedded ? "text-body-medium" : "" }, hl.blurb), btn);
    });
    const wid = P + "welcome";
    return h("section", { class: (embedded ? "setting-section " : "") + k("welcome"), id: wid, "aria-labelledby": wid + "-h" },
      h("h2", { id: wid + "-h", class: embedded ? "text-title-large" : "" }, "Welcome to Roxtra"),
      h("p", { class: embedded ? "text-body-medium" : "" }, "Six things most people want. Turn on the ones you like; you can change everything below at any time. Everything stays on this computer: there is no Roxtra server."),
      h("div", { class: k("wgrid") }, tiles),
      h("p", { class: k("wnote") + (embedded ? " text-body-medium" : "") }, "Alt+Shift+S toggles Streamer mode. The ROXTRA toolbar button shows switches for the current page."),
      h("div", { class: k("wact") },
        h("button", { type: "button", class: btnCls("pri", true), onclick: (e: Event) => { if (real(e)) applyPreset("recommended"); } }, "Use the Recommended setup"),
        h("button", { type: "button", class: embedded ? btnCls("btn") : "", onclick: (e: Event) => { if (real(e)) dismissWelcome(); } }, "Got it, hide this"),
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
  listen(C.reset, "click", async (e) => {
    if (!real(e) || !confirm("Reset all Roxtra settings to defaults?")) return;
    if (embedded) { // only what this panel offers: the options-page-only settings keep their values
      const patch: Settings = {}; for (const o of offered) patch[o.id] = o.default;
      commit(patch); toast("All settings shown here reset"); return;
    }
    try { await resetSettings(); } catch { toast("Could not reset"); return; }
    cur = { ...DEFAULTS }; syncAll(); filter(); toast("All settings reset");
  });
  listen(C.exportBtn, "click", async (e) => {
    if (!real(e)) return;
    // friend data (pins, Best friends, Titles, categories) of every account on this device rides along under one key; see friendcat.ts
    const friends = await readFriendData(chrome.storage.local).catch(() => null);
    if (!friends) { toast("Could not read friend data. Settings were not exported."); return; }
    const fd = collectFriendData(friends);
    const url = URL.createObjectURL(new Blob([JSON.stringify(fd ? { ...cur, [FRIEND_DATA_KEY]: fd } : cur, null, 2)], { type: "application/json" }));
    const a = h("a", { href: url, download: "roxtra-settings.json" }); a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  listen(C.importBtn, "click", (e) => { if (real(e)) file.click(); });

  let pendingCss: string | null = null;
  listen(dlgCss, "click", (e) => {
    if (pendingCss == null || embedded || !real(e)) return;
    commit({ [CSS_ID]: pendingCss }); pendingCss = null; dlgCss.hidden = true;
    dlgBody.querySelector("." + k("css-box"))?.replaceChildren(h("p", null, "Custom CSS applied."));
  });
  listen(file, "change", async (e) => {
    const f = file.files?.[0]; file.value = "";
    if (!f || !real(e)) return;
    let data: unknown;
    try { data = JSON.parse(await f.text()); } catch { toast("That is not a settings file"); return; }
    if (!data || typeof data !== "object" || Array.isArray(data)) { toast("That is not a settings file"); return; }
    const plan = planImport(OPTIONS, data, cur);
    commit(onlyOffered(plan.apply));
    pendingCss = embedded ? null : plan.css;
    const body: (HTMLElement | null)[] = [h("p", null, `${plan.imported} setting${plan.imported === 1 ? "" : "s"} imported.` + (plan.ignored ? ` ${plan.ignored} entr${plan.ignored === 1 ? "y was" : "ies were"} skipped because ${plan.ignored === 1 ? "it was" : "they were"} unknown or not valid.` : ""))];
    const fd = (data as Record<string, unknown>)[FRIEND_DATA_KEY];
    if (fd !== undefined) {
      let note = "The friend data in this file was not valid and was skipped.";
      try {
        const m = mergeFriendData(await readFriendData(chrome.storage.local), fd); // merged, never replaced: nothing already here is lost
        if (Object.keys(m.set).length) { await chrome.storage.local.set(m.set); pingWorker(Object.keys(m.set)); } // pins feed friend notifications
        note = m.accounts ? `Friend pins, Best friends, titles and categories merged for ${m.accounts} account${m.accounts === 1 ? "" : "s"}.` : fd && typeof fd === "object" ? "Friend data: nothing new to add." : note;
      } catch { note = "The friend data in this file could not be saved."; }
      body.push(h("p", null, note));
    }
    if (plan.blocked.length) body.push(h("p", null, `These ${plan.blocked.length} were not turned on because they act on your account, run in the background or can start Roblox:`),
      h("ul", null, plan.blocked.map((b) => h("li", null, b.label))), h("p", null, "Turn them on yourself if you want them."));
    if (plan.kept.length) body.push(h("p", null, `These ${plan.kept.length} safety prompt${plan.kept.length === 1 ? " was" : "s were"} kept as ${plan.kept.length === 1 ? "it was" : "they were"} (a file can never turn one off or loosen it):`),
      h("ul", null, plan.kept.map((b) => h("li", null, b.label))));
    if (plan.css && embedded) body.push(h("p", { class: k("warn") }, "This file also contains custom CSS. It has NOT been applied: custom CSS can only be set on the ROXTRA options page."));
    else if (plan.css) body.push(h("div", { class: k("css-box") },
      h("p", { class: k("warn") }, "This file also contains custom CSS. It has NOT been applied. CSS from someone else can hide or move buttons, including the ones that ask you to confirm."),
      h("textarea", { readonly: true, "aria-label": "Custom CSS from the file (read only)" }, plan.css)));
    dlgBody.replaceChildren(...body.filter((x): x is HTMLElement => !!x));
    const ta = dlgBody.querySelector("textarea"); if (ta) ta.value = plan.css!;
    dlgCss.hidden = !pendingCss;
    dlg.showModal();
  });

  listen(C.recBtn, "click", (e) => { if (real(e)) applyPreset("recommended"); });
  listen(C.minBtn, "click", (e) => { if (real(e)) applyPreset("minimal"); });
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
  for (const name of new Set(offered.map((o) => o.group))) if (!groups.some((g) => g.name === name)) { const g = buildGroup(name); if (g) groups.push(g); }
  // Theme packs (themePackUi.ts) open the Appearance group. Not a registry row: search, counts and "Reset group" leave them alone.
  groups.find((g) => g.name === "Appearance")?.body.firstElementChild?.prepend(themePackPanel({ embedded, btn: btnCls, toast, settings: () => cur }));
  const about = buildAbout();
  // opened from a section's settings button (?q=): the search result comes first, not the welcome card
  if (!seen[WELCOME_KEY] && !opts.q) { welcomeEl = buildWelcome(); root.append(welcomeEl); }
  root.append(...groups.map((g) => g.section), emptyEl, about);
  if (nav) nav.append(...groups.map((g) => g.nav!), h("a", { class: "nv sep", href: "#about", onclick: (e: Event) => { e.preventDefault(); about.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" }); } }, svg("About"), h("span", { class: "nm" }, "About")));
  syncAll();
  (C.shell ?? container).classList.add("ready");
  if (opts.q) { qEl.value = opts.q; filter(); }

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
  cleanups.push(watchSettings((next) => {
    const same = Object.keys(next).every((key) => next[key] === cur[key]);
    if (same) return;
    cur = next; syncAll(); if (searching() || changedEl.checked) filter();
  }));

  return { destroy() { cleanups.forEach((f) => f()); cleanups.length = 0; clearTimeout(toastT); cancelAnimationFrame(raf); } };
}
