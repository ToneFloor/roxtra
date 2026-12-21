// The extension page and the Roblox panel share one registry, layout and set of controls.
import { DEFAULTS, GROUPS, OPTIONS, loadSettings, resetSettings, saveSettings, watchSettings, type Opt, type Settings } from "./settings";
import { saveSiteSettings, withPanelWrite } from "./settingsCore";
import { h } from "./dom";
import { dock } from "./dock";
import { PRESET_INFO, presetPatch, type PresetName } from "./presets";
import { blockingParent, haystack, highlightRanges, isActive, isChanged, matches, norm, orderGroup, splitDesc, tokens } from "./optionsearch";
import { CSS_ID, planImport } from "./settingsImport";
import { FRIEND_DATA_KEY, readFriendData, collectFriendData, mergeFriendData } from "./friendcat";
import { GROUP_ICON, emptyArt, icon, type IconName } from "./icons";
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
type Row = { o: Opt; el: HTMLElement; hay: string; lbl: HTMLElement; short: HTMLElement; more: HTMLDetailsElement | null; moreP: HTMLElement | null; restText: string; ctl: Control; out: HTMLElement | null; hint: HTMLButtonElement | null; autoOpen: boolean; group: Grp; hl: boolean };
type Grp = { name: string; section: HTMLElement; toggle: HTMLButtonElement; body: HTMLElement; count: HTMLElement; reset: HTMLButtonElement; rows: Row[] };

// Navigation chooses which existing controls to show.
export type SettingsPage = (rows: Map<string, Row>, refresh: () => void, signal: AbortSignal) => {
  scope(search: boolean): Set<string> | null;
  search?(query: string, roxtraCount: number): number;
  changed(): boolean;
  home(): void;
  sync(settings: Settings, changed: number): void;
  filtered(): void;
};

/** The elements the UI drives: shared by both views. */
type Chrome = {
  root: HTMLElement; shell: HTMLElement; status: HTMLElement; q: HTMLInputElement;
  reset: HTMLElement; exportBtn: HTMLElement; importBtn: HTMLElement; file: HTMLInputElement; dlg: HTMLDialogElement; dlgBody: HTMLElement; dlgCss: HTMLButtonElement;
  toast: HTMLElement; recBtn: HTMLElement; minBtn: HTMLElement;
};

export type SettingsUi = { refresh(): void; destroy(): void };

/** Not offered in the panel inside roblox.com (the options page only): Custom CSS and every option that acts on the account. */
export const embeddedHidden = (o: Opt): boolean => o.id === CSS_ID || o.risk === "acts-on-account";

export async function mountSettingsUi(container: HTMLElement, opts: {
  embedded: boolean; q?: string; page: SettingsPage; copy: Record<string, [string, string, string?]>;
  actions: Record<string, string>;
  choiceNames: Record<string, Record<string, string>>;
}): Promise<SettingsUi> {
  const embedded = opts.embedded;
  const tree = container.getRootNode() as Document | ShadowRoot;
  /** Inside roblox.com a page script shares this DOM. Options that act on the account and Custom CSS are offered on the
   *  options page only (a link points there), so nothing here can switch them on or change the CSS. */
  const offered = embedded ? OPTIONS.filter((o) => !embeddedHidden(o)) : OPTIONS;
  const offeredIds = new Set(offered.map((o) => o.id));
  const onlyOffered = (patch: Settings): Settings => (embedded ? Object.fromEntries(Object.entries(patch).filter(([id]) => offeredIds.has(id))) : patch);

  // ───────── toolbar, dialog and toast ─────────
  function findChrome(): Chrome {
    const $ = <T extends HTMLElement>(id: string) => container.querySelector<T>("#" + id)!;
    return { root: $("root"), shell: $("shell"), status: $("status"), q: $("q"), reset: $("reset"), exportBtn: $("export"), importBtn: $("import"),
      file: $("file"), dlg: $("imp"), dlgBody: $("imp-body"), dlgCss: $("imp-css"), toast: $("toast"), recBtn: $("preset-recommended"), minBtn: $("preset-minimal") };
  }
  const C = findChrome();
  const { root, status: statusEl, q: qEl, toast: toastEl, dlg, dlgBody, dlgCss, file } = C;
  // A retry reuses the search box. Attach listeners only after the initial read succeeds.
  let confirmed = await loadSettings();
  let cur = { ...confirmed };
  const cleanups: (() => void)[] = [];
  const listen = <E extends EventTarget>(t: E, type: string, fn: (e: Event) => void, o?: AddEventListenerOptions) => { t.addEventListener(type, fn, o); cleanups.push(() => t.removeEventListener(type, fn, o)); };

  // Keep checks on saving handlers even if a control moves outside the guarded frame.
  const real = (e: Event) => !embedded || e.isTrusted;

  // ───────── state ─────────
  const byId = new Map(OPTIONS.map((o) => [o.id, o]));
  const rows = new Map<string, Row>();
  const groups: Grp[] = [];

  // ───────── toast ─────────
  let toastT = 0;
  let undock: (() => void) | undefined;
  cleanups.push(() => undock?.());
  let undoExpected: Settings | undefined;
  function dismissToast() {
    clearTimeout(toastT);
    undock?.();
    undock = undefined;
    undoExpected = undefined;
    toastEl.classList.remove("on", "act");
    if (toastEl.contains(tree.activeElement)) root.focus({ preventScroll: true });
    toastEl.querySelector("button")?.remove();
  }
  function toast(msg: string, action?: { undo: Settings; expected: Settings; focus?: Control }) {
    undoExpected = action?.expected;
    toastEl.replaceChildren(h("span", null, msg));
    toastEl.classList.toggle("act", !!action);
    if (action) toastEl.append(h("button", { type: "button", onclick: async (e: Event) => {
      if (!e.isTrusted) return;
      dismissToast();
      if (action.focus instanceof HTMLTextAreaElement) editing.delete(action.focus);
      const restored = commit(action.undo, false, action.expected);
      action.focus?.focus();
      if (!await restored) toast("Could not undo. Check the latest settings.");
    } }, "Undo"));
    toastEl.classList.add("on");
    // During a Roblox layout replacement, docking a detached toast would move it out of the panel.
    if (embedded && toastEl.isConnected) {
      undock?.();
      undock = dock(toastEl, "center");
    }
    clearTimeout(toastT); toastT = window.setTimeout(dismissToast, action ? 8000 : 1400);
  }

  // ───────── saving (saveSettings runs one at a time, in order) ─────────
  // An earlier save event must not undo a later click that is still queued.
  const pending = new Set<Settings>();
  function showSaved(next: Settings) {
    confirmed = next;
    const merged: Settings = Object.assign({}, next, ...pending);
    const keys = Object.keys(merged);
    if (keys.length === Object.keys(cur).length && keys.every(key => merged[key] === cur[key])) return;
    cur = merged;
    syncAll();
    if (searching() || page.changed()) filter();
  }
  async function refreshSaved() {
    const before = confirmed;
    const latest = await loadSettings().catch(() => confirmed);
    if (confirmed === before) showSaved(latest); // A storage event during the read takes precedence.
  }
  async function persist(patch: Settings, notify: boolean, expected?: Settings) {
    pending.add(patch);
    try {
      await (embedded ? saveSiteSettings : saveSettings)(patch, expected);
      pending.delete(patch);
      // Another tab may have overwritten this edit while it was still covering incoming changes.
      const matches = () => Object.keys(patch).every(id => confirmed[id] === patch[id]);
      if (!matches()) await refreshSaved();
      if (notify && embedded && !pending.size && !undoExpected && matches()) toast("Saved");
      return true;
    } catch {
      pending.delete(patch);
      if (!expected) toast("Could not save"); // Undo and import report their own failures.
      await refreshSaved();
      return false;
    }
  }

  /** Apply a change to every open view and save it. */
  function commit(patch: Settings, singleEdit = false, expected?: Settings) {
    const preset = cur["streamer.preset"];
    if (patch["streamer.preset"] === "off" && preset !== "off") patch = { ...patch, "streamer.last": preset };
    Object.assign(cur, patch);
    const saved = persist(patch, singleEdit, expected);
    syncAll();
    if (!singleEdit || page.changed()) filter();
    return saved;
  }
  function set(id: string, v: boolean | string | number) {
    const previous = cur[id];
    const patch: Settings = { [id]: v };
    if (page.changed() && previous !== v && v === DEFAULTS[id]) {
      const row = rows.get(id)!;
      const focused = row.el.contains(tree.activeElement);
      const saved = commit(patch);
      toast(`${row.o.label} reset`, { undo: { [id]: previous }, expected: patch, focus: row.ctl });
      if (focused && row.el.hidden) toastEl.querySelector("button")?.focus({ preventScroll: true });
      return saved;
    }
    return commit(patch, true);
  }

  // ───────── building the page (once) ─────────
  function rangeLabel(id: string, value: string) {
    switch (id) {
      case "peek.delay": return (Number(value) / 1000).toFixed(2) + " s";
      case "queueJoin.interval": return value + " s";
      case "trades.fairBand":
      case "layout.width": return value + "%";
      case "profile.copyOutfitCap": return Number(value).toLocaleString("en-US") + " R$";
      case "avatar.accessoryCap": return value + (value === "1" ? " item" : " items");
      case "notify.quietFrom":
      case "notify.quietTo": return value.padStart(2, "0") + ":00";
      default: return value;
    }
  }

  const editing = new Set<Control>();
  function control(o: Opt, labelId: string): { ctl: Control; wrap: HTMLElement; out: HTMLElement | null } {
    const v = cur[o.id];
    switch (o.type) {
      case "toggle": {
        const i = h("input", { type: "checkbox", role: "switch", "aria-labelledby": labelId, onchange: (e: Event) => { if (real(e)) set(o.id, i.checked); else syncAll(); } });
        return { ctl: i, wrap: h("label", { class: "sw" }, i, h("i")), out: null };
      }
      case "select": {
        const s = h("select", { "aria-labelledby": labelId, onchange: (e: Event) => { if (real(e)) set(o.id, s.value); else syncAll(); } },
          o.choices!.map((c) => h("option", { value: c.value }, c.label)));
        return { ctl: s, wrap: s, out: null };
      }
      case "color": {
        const c = h("input", { type: "color", "aria-labelledby": labelId, oninput: (e: Event) => { if (real(e)) set(o.id, c.value); else syncAll(); } });
        return { ctl: c, wrap: c, out: null };
      }
      case "range": {
        const out = h("span", { class: "val" }, String(v));
        const r = h("input", { type: "range", min: o.min, max: o.max, step: o.step, "aria-labelledby": labelId,
          oninput: (e: Event) => {
            if (!real(e)) return;
            editing.add(r);
            out.textContent = rangeLabel(o.id, r.value);
            r.setAttribute("aria-valuetext", out.textContent);
          },
          onchange: (e: Event) => {
            editing.delete(r);
            if (real(e)) set(o.id, Number(r.value)); else syncAll();
          },
          // A canceled drag may skip change. Touch sends change after capture ends.
          onlostpointercapture: () => requestAnimationFrame(() => {
            if (editing.delete(r)) syncAll();
          }),
        });
        return { ctl: r, wrap: h("span", { class: "rng" }, r, out), out };
      }
      case "textarea": {
        let t = 0;
        let draft: { value: string } | undefined;
        const flush = async () => {
          const attempt = draft;
          if (!attempt) return;
          clearTimeout(t); t = 0;
          error.hidden = true;
          const saved = await set(o.id, attempt.value);
          if (draft !== attempt) return;
          if (!saved && editing.has(ta)) { error.hidden = false; return; }
          draft = undefined;
          editing.delete(ta);
          if (tree.activeElement !== ta) {
            ta.value = String(cur[o.id] ?? o.default);
            if (page.changed()) filter();
          }
        };
        cleanups.push(() => clearTimeout(t));
        const error = h("div", { role: "alert", hidden: true }, "Draft not saved. ",
          h("button", { type: "button", onclick: (e: Event) => { if (real(e) && !ta.disabled) void flush(); } }, "Try again"));
        const ta = h("textarea", { spellcheck: false, placeholder: o.id === "adv.customCss" ? "/* your css */" : o.id === "home.greetingMine" ? "One per line, e.g. {time}, {name}! Ready to play?" : "", "aria-labelledby": labelId,
          oninput: (e: Event) => {
            if (!real(e)) return;
            if (undoExpected && Object.hasOwn(undoExpected, o.id)) dismissToast();
            draft = { value: ta.value };
            editing.add(ta);
            error.hidden = true;
            clearTimeout(t); t = window.setTimeout(flush, 500);
          },
          onchange: (e: Event) => { if (real(e) && t) void flush(); },
          onblur: () => { if (!draft) ta.value = String(cur[o.id] ?? o.default); } });
        return { ctl: ta, wrap: h("div", { style: { width: "100%" } }, ta, error), out: null };
      }
    }
  }

  function buildRow(o: Opt, depth: number, g: Grp): Row {
    const lid = "l-" + o.id, sid = "s-" + o.id;
    const { ctl, wrap, out } = control(o, lid);
    if (o.type !== "toggle") ctl.addEventListener("blur", () => {
      if (page.changed() && !isChanged(o, cur)) filter();
    });
    const { short, rest } = opts.copy[o.id]
      ? { short: opts.copy[o.id][1], rest: opts.copy[o.id][2] ?? o.desc ?? "" } : splitDesc(o.desc);
    const lbl = h("span", { class: "lbl", id: lid }, o.label);
    const badges: HTMLElement[] = [];
    if (o.risk === "acts-on-account" && !opts.embedded) badges.push(h("span", { class: "badge risk" }, svg("warn"),
      opts.actions[o.id] ?? "Can change your account"));
    if (o.risk === "background") badges.push(h("span", { class: "badge bgd" }, svg("bg"), "Runs in the background"));
    if (o.risk === "launches") badges.push(h("span", { class: "badge launch" }, svg("warn"), "Can launch Roblox"));
    if (badges.length) badges[0].id = "risk-" + o.id;
    const shortEl = h("div", { class: "short", id: sid }, short);
    let more: HTMLDetailsElement | null = null, moreP: HTMLElement | null = null;
    const metaBits = [o.needs === "login" ? "Needs you to be logged in to Roblox" : "", o.page ? `Works on ${o.page}` : ""].filter(Boolean);
    if (rest || metaBits.length) {
      moreP = h("p", null, rest);
      const summary = h("summary", { title: "More details", "aria-label": "More about " + o.label }, icon("info", 16));
      more = h("details", { class: "more" }, summary, moreP);
    }
    const meta = metaBits.length ? h("div", { class: "meta" }, metaBits.map((m) => h("span", null, m))) : null;
    if (meta) more!.append(meta);
    const hint = !o.parent ? null : h("button", { class: "requires", id: "n-" + o.id, type: "button", onclick: () => {
        const parent = rows.get(blockingParent(o, cur, byId)?.id ?? o.parent!);
        parent?.el.scrollIntoView({ block: "center" });
        parent?.ctl.focus({ preventScroll: true });
      } });
    const el = h("div", { class: "row" + (o.type === "textarea" ? " stack" : "") + (depth ? " nest" : ""), "data-id": o.id },
      h("span", { class: "chg", title: "Changed from the default" }),
      h("div", { class: "txt" }, h("div", { class: "ltop" }, lbl, badges), shortEl, more, hint),
      h("div", { class: "ctl" }, wrap));
    if (depth) el.style.setProperty("--d", String(depth));
    if (o.id === "adv.customCss") el.querySelector(".ctl")!.before(h("div", { class: "warn" }, "Careful: CSS from other people can hide or move buttons, including the ones that ask you to confirm. Only paste CSS you trust."));
    ctl.setAttribute("aria-describedby", badges.length ? sid + " " + badges[0].id : sid);
    return { o, el, hay: haystack(o), lbl, short: shortEl, more, moreP, restText: rest, ctl, out, hint, autoOpen: false, group: g, hl: false };
  }

  const collapsed = new Set<string>();

  function setOpen(g: Grp, open: boolean) {
    g.toggle.setAttribute("aria-expanded", String(open));
    g.body.hidden = !open;
  }
  const searching = () => tokens(qEl.value).length > 0;

  function buildGroup(name: string): Grp | null {
    const gopts = offered.filter((o) => o.group === name);
    if (!gopts.length) return null;
    const sid = "g-" + name.replace(/\s+/g, "-");
    const toggle = h("button", { type: "button", class: "gtoggle", "aria-expanded": "true", "aria-controls": "gb-" + sid }) as HTMLButtonElement;
    const count = h("span", { class: "gc" }, String(gopts.length));
    toggle.append(svg(name, "gi"), h("span", null, name), count, svg("chev", "chev"));
    const reset = h("button", { type: "button", class: "gres", "aria-label": `Reset the ${name} group to its defaults`, title: "Put every setting in this group back to its default" }, "Reset group") as HTMLButtonElement;
    const inner = h("div", { class: "gin" }); // the one grid item of the body: the open/close animation (grid-template-rows 0fr to 1fr) clips it
    const body = h("div", { class: "gbody", id: "gb-" + sid }, inner);
    const section = h("section", { class: "grp", id: sid, "data-group": name }, h("div", { class: "gh" }, h("h2", null, toggle), reset), body);
    const g: Grp = { name, section, toggle, body, count, reset, rows: [] };
    for (const { opt, depth } of orderGroup(gopts)) {
      const copy = opts.copy[opt.id];
      const names = opts.choiceNames[opt.id];
      const choices = names ? opt.choices?.map(c => ({ value: c.value, label: names[c.value] ?? c.label })) : opt.choices;
      const r = buildRow(copy ? { ...opt, label: copy[0], choices } : opt, depth, g);
      if (copy) r.hay += haystack({ ...opt, desc: copy.slice(1).join(" ") });
      g.rows.push(r); rows.set(opt.id, r); inner.append(r.el);
    }
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      setOpen(g, open); if (open) collapsed.delete(name); else collapsed.add(name);
      page.filtered();
    });
    reset.addEventListener("click", (e) => { if (real(e)) resetGroup(g); });
    return g;
  }

  function resetGroup(g: Grp) {
    const patch: Settings = {}, undo: Settings = {};
    for (const r of g.rows) if (isChanged(r.o, cur)) { patch[r.o.id] = r.o.default; undo[r.o.id] = cur[r.o.id]; }
    const n = Object.keys(patch).length;
    if (!n) return;
    commit(patch);
    toast(`${g.name}: ${n} setting${n === 1 ? "" : "s"} reset`, { undo, expected: patch });
  }

  // ───────── showing current values ─────────
  let lastChanged = 0, lastShown = offered.length;
  function syncAll() {
    // A newer edit here or in another tab supersedes the pending Undo.
    if (undoExpected && Object.entries(undoExpected).some(([id, value]) => cur[id] !== value)) dismissToast();
    let changed = 0;
    for (const g of groups) {
      let gc = 0;
      for (const r of g.rows) {
        const o = r.o, v = cur[o.id] ?? o.default;
        const active = isActive(o, cur, byId);
        if (o.type === "toggle") (r.ctl as HTMLInputElement).checked = v === true;
        else if (!editing.has(r.ctl) && !(o.type === "textarea" && tree.activeElement === r.ctl)) {
          r.ctl.value = String(v);
          if (r.out) { r.out.textContent = rangeLabel(o.id, String(v)); r.ctl.setAttribute("aria-valuetext", r.out.textContent); }
        }
        r.ctl.disabled = !active;
        r.el.classList.toggle("off", !active);
        const ch = isChanged(o, cur);
        r.el.classList.toggle("changed", ch);
        if (ch) gc++;
        if (r.hint) {
          const b = active ? undefined : blockingParent(o, cur, byId);
          const parentId = b?.id ?? o.parent!;
          const parent = rows.get(parentId);
          if (!parent) {
            const label = opts.copy[parentId]?.[0] ?? byId.get(parentId)?.label;
            r.hint.textContent = (active ? "Part of " : "Requires ") + label + " in full Roxtra settings";
            r.hint.disabled = true;
          } else {
            r.hint.disabled = false;
            const label = parent.o.label;
            const allowed = Array.isArray(o.parentValue) ? o.parentValue : [o.parentValue];
            const choices = b && parent.ctl instanceof HTMLSelectElement
              ? [...parent.ctl.options].filter(c => allowed.includes(c.value)).map(c => c.label).join(" or ") : "";
            const message = !b ? "Part of " + label : choices ? "Choose " + choices + " in " + label : "Turn on " + label;
            if (r.hint.textContent !== message) r.hint.replaceChildren(icon("arrow-up", 13), message);
            r.hint.title = "Go to " + label;
          }
          r.ctl.setAttribute("aria-describedby", "s-" + o.id + (o.risk ? " risk-" + o.id : "") + " n-" + o.id);
        }
      }
      g.reset.disabled = gc === 0;
      changed += gc;
    }
    lastChanged = changed;
    page.sync(cur, changed);
    updateStatus();
  }
  function updateStatus() {
    const filtering = searching() || page.changed();
    if (searching()) statusEl.textContent = `${lastShown} ${lastShown === 1 ? "match" : "matches"}`;
    else statusEl.textContent = filtering ? `Showing ${lastShown} of ${offered.length} settings`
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

  const emptyEl = h("div", { class: "empty", hidden: true });
  let resultView: string | boolean = false;
  function filter() {
    const q = qEl.value, toks = tokens(q), searchingNow = toks.length > 0;
    const scope = page.scope(searchingNow);
    const onlyChanged = page.changed(), filtering = searchingNow || onlyChanged;
    const view = searchingNow ? q : onlyChanged;
    if (view !== resultView) collapsed.clear();
    resultView = view;
    const vis = new Set<string>();
    for (const r of rows.values()) {
      // Clearing text or crossing a default can be an intermediate step in an edit.
      const inProgress = r.o.type !== "toggle" && (r.ctl === tree.activeElement || editing.has(r.ctl));
      if (scope ? scope.has(r.o.id) : matches(r.hay, q) && (!onlyChanged || inProgress || isChanged(r.o, cur))) vis.add(r.o.id);
    }
    const ctx = new Set<string>();
    for (const id of vis) {
      const o = byId.get(id);
      if (o?.requires && !vis.has(o.requires) && rows.has(o.requires)) ctx.add(o.requires);
      for (let p = o?.parent, n = 0; p && n < 8; p = byId.get(p)?.parent, n++) if (!vis.has(p) && rows.has(p)) ctx.add(p);
    }
    let total = 0;
    for (const g of groups) {
      let n = 0, editingDefault = false;
      for (const r of g.rows) {
        const show = vis.has(r.o.id), isCtx = !show && ctx.has(r.o.id);
        r.el.hidden = !(show || isCtx);
        r.el.classList.toggle("ctx", isCtx);
        const hl = show && toks.length > 0;
        if (hl || r.hl) {
          renderHL(r.lbl, r.o.label, q, hl);
          let summary = opts.copy[r.o.id]?.[1] || splitDesc(r.o.desc).short;
          if (hl && r.o.choices && !matches(" " + norm(r.o.label + " " + summary), q)) {
            const choice = r.o.choices.find(c => matches(" " + norm(c.label), q));
            if (choice) summary += ` Options include “${choice.label}”.`;
          }
          renderHL(r.short, summary, q, hl);
          if (r.moreP) {
            renderHL(r.moreP, r.restText, q, hl);
            const hit = hl && highlightRanges(r.restText, q).length > 0 && !highlightRanges(summary, q).length && !highlightRanges(r.o.label, q).length;
            if (hit && !r.more!.open) { r.more!.open = true; r.autoOpen = true; }
            else if (!hit && r.autoOpen) { r.more!.open = false; r.autoOpen = false; }
          }
          r.hl = hl;
        }
        if (show && onlyChanged && !isChanged(r.o, cur)) editingDefault = true;
        else if (show) n++;
      }
      total += n;
      g.section.hidden = (filtering || !!scope) && n === 0 && !editingDefault;
      g.count.textContent = String(filtering ? n : g.rows.length);
      setOpen(g, !collapsed.has(g.name));
    }
    const native = page.search?.(searchingNow ? q : "", total) ?? 0;
    lastShown = filtering ? total + native : offered.length;
    const none = filtering && !native && vis.size === 0;
    emptyEl.hidden = !none;
    if (none) {
      emptyEl.replaceChildren(emptyArt("search"),
        h("b", null, toks.length ? `No settings match “${q.trim()}”` : "Nothing has been changed yet"),
        h("p", null, toks.length ? "Try a shorter or different word, like “trade”, “server” or “dark”." : "Every setting is still at its default."),
        h("button", { type: "button", class: "pri", onclick: () => {
          if (!toks.length) { page.home(); return; }
          qEl.value = ""; filter(); qEl.focus();
        } }, toks.length ? "Clear search" : "Quick settings"));
    }
    updateStatus();
    page.filtered();
  }
  let raf = 0;
  const scheduleFilter = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(filter); };

  // ───────── presets ─────────
  function applyPreset(name: PresetName) {
    const patch = onlyOffered(presetPatch(offered, name, cur));
    const ids = Object.keys(patch), n = ids.length;
    if (!n) { toast(`${PRESET_INFO[name].title}: already set`); return; }
    const undo: Settings = {}; for (const id of ids) undo[id] = cur[id];
    commit(patch);
    toast(`${PRESET_INFO[name].title}: ${n} setting${n === 1 ? "" : "s"} changed`, { undo, expected: patch });
  }

  function buildAbout(): HTMLElement {
    return h("section", { class: "grp about", id: "about" },
      h("h2", null, svg("About"), "About"),
      h("div", { class: "abody" },
        h("p", null, h("b", null, `Roxtra ${chrome.runtime.getManifest().version}`), " · Licence: GPL-3.0"),
        h("p", { class: "mut" }, "Some features are adapted from RoValra (GPL-3.0) by Valra. Roxtra's feature list was informed by studying RoGold's behaviour; no RoGold code is used."),
        h("p", { class: "mut" }, "Ideas also from BTRoblox and RoSeal (no code). Roxtra is not affiliated with RoValra."),
        h("p", { class: "priv" }, "Private build: not for distribution")));
  }

  // ───────── header actions ─────────
  listen(C.reset, "click", async (e) => {
    if (!real(e) || !confirm(embedded ? "Reset the Roxtra settings shown here to defaults?" : "Reset all Roxtra settings to defaults?")) return;
    try {
      if (embedded) await saveSiteSettings("reset");
      else await resetSettings();
      toast(embedded ? "All settings shown here reset" : "All settings reset");
    } catch { toast("Could not reset"); }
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
  const cssLabel = dlgCss.textContent;
  listen(dlgCss, "click", async (e) => {
    if (pendingCss == null || embedded || !real(e)) return;
    dlgCss.disabled = true;
    const saved = await commit({ [CSS_ID]: pendingCss });
    dlgCss.disabled = false;
    if (!saved) {
      dlgCss.textContent = "Could not save CSS. Try again";
      return;
    }
    pendingCss = null; dlgCss.hidden = true;
    dlgBody.querySelector(".css-box")?.replaceChildren(h("p", null, "Custom CSS applied."));
  });
  listen(file, "change", async (e) => {
    const f = file.files?.[0]; file.value = "";
    if (!f || !real(e)) return;
    let data: unknown;
    try { data = JSON.parse(await f.text()); } catch { toast("That is not a settings file"); return; }
    if (!data || typeof data !== "object" || Array.isArray(data)) { toast("That is not a settings file"); return; }
    const plan = planImport(OPTIONS, data, cur, embedded);
    const patch = onlyOffered(plan.apply);
    const saved = !Object.keys(patch).length || await commit(patch, false, plan.expected);
    pendingCss = embedded ? null : plan.css;
    dlgCss.textContent = cssLabel;
    dlg.querySelector("#imp-title")!.textContent = saved ? "Import finished" : "Settings could not be imported";
    const body: (HTMLElement | null)[] = [h("p", null, `${plan.imported} setting${plan.imported === 1 ? "" : "s"} imported.` + (plan.ignored ? ` ${plan.ignored} entr${plan.ignored === 1 ? "y was" : "ies were"} skipped because ${plan.ignored === 1 ? "it was" : "they were"} unknown or not valid.` : ""))];
    if (!saved) body[0] = h("p", { role: "alert" }, "Could not save the imported settings. Try importing the file again.");
    if (plan.skippedActions) body.push(h("p", null, "Settings that act on your account stayed the same. You can change them in Full Roxtra settings."));
    const fd = (data as Record<string, unknown>)[FRIEND_DATA_KEY];
    if (fd !== undefined) {
      let note = "The friend data in this file was not valid and was skipped.";
      try {
        const m = await withPanelWrite(async () => {
          const merged = mergeFriendData(await readFriendData(chrome.storage.local), fd);
          const keys = Object.keys(merged.set);
          if (keys.length) { await chrome.storage.local.set(merged.set); pingWorker(keys); }
          return merged;
        });
        note = m.accounts ? `Friend pins, Best friends, titles and categories merged for ${m.accounts} account${m.accounts === 1 ? "" : "s"}.` : fd && typeof fd === "object" ? "Friend data: nothing new to add." : note;
      } catch { note = "The friend data in this file could not be saved."; }
      body.push(h("p", null, note));
    }
    const item = ({ id, label }: { id: string; label: string }) => h("li", null, rows.get(id)?.o.label ?? label);
    if (plan.blocked.length) body.push(h("p", null, "An import cannot enable settings that act on your account, run in the background or start Roblox."),
      h("ul", null, plan.blocked.map(item)), h("p", null, "You can enable these settings yourself."));
    if (plan.kept.length) body.push(h("p", null, "Your safety settings stayed the same. An import cannot weaken them."),
      h("ul", null, plan.kept.map(item)));
    if (plan.css && embedded) body.push(h("p", { class: "warn" }, "This file also contains custom CSS. It has NOT been applied: custom CSS can only be set on the ROXTRA options page."));
    else if (plan.css) body.push(h("div", { class: "css-box" },
      h("p", { class: "warn" }, "This file also contains custom CSS. It has NOT been applied. CSS from someone else can hide or move buttons, including the ones that ask you to confirm."),
      h("textarea", { readonly: true, "aria-label": "Custom CSS from the file (read only)" }, plan.css)));
    dlgBody.replaceChildren(...body.filter((x): x is HTMLElement => !!x));
    const ta = dlgBody.querySelector("textarea"); if (ta) ta.value = plan.css!;
    dlgCss.hidden = !pendingCss;
    // The backup can turn off this panel before the import report opens.
    if (embedded && (!dlg.isConnected || (saved && patch["settings.inRoblox"] === false))) {
      alert(Array.from(dlgBody.querySelectorAll("p,li"), el => el.textContent).join("\n"));
    } else dlg.showModal();
  });

  listen(C.recBtn, "click", (e) => { if (real(e)) applyPreset("recommended"); });
  listen(C.minBtn, "click", (e) => { if (real(e)) applyPreset("minimal"); });
  listen(qEl, "input", scheduleFilter);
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
  const controller = new AbortController();
  let page: ReturnType<SettingsPage>;
  function destroy() {
    controller.abort();
    cleanups.splice(0).forEach(f => f());
    clearTimeout(toastT);
    cancelAnimationFrame(raf);
  }
  try {
    for (const name of new Set([...GROUPS, ...offered.map(o => o.group)])) {
      const group = buildGroup(name);
      if (group) groups.push(group);
    }
    root.append(themePackPanel({ embedded, toast, settings: () => cur, signal: controller.signal }));
    root.append(...groups.map((g) => g.section), emptyEl, buildAbout());
    if (opts.q) qEl.value = opts.q;
    page = opts.page(rows, filter, controller.signal);
    syncAll();
    filter();
    cleanups.push(watchSettings(showSaved));
    C.shell.classList.add("ready");
    return { refresh: filter, destroy };
  } catch (error) {
    destroy();
    throw error;
  }
}
