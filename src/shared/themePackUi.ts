// "Theme packs" block at the top of the Appearance group (options page and the ROXTRA tab inside Roblox's settings).
// Import (file or pasted JSON), preview, apply, remove, export, and the built-in packs. Everything a pack brings is checked by
// validatePack() first; the pack's own free-form CSS is only applied when the user ticks the box for it. Applying stores the
// compiled CSS (PACK_CSS_KEY) that content/global.ts injects at document_start, plus the clean pack (PACK_KEY) for this view.
import { h } from "./dom";
import { BUILTIN_PACKS } from "./themePacks";
import { COLOR_TOKENS, PACK_CSS_KEY, PACK_KEY, checkCss, storedCss, validatePack, type ThemePack } from "./themePack";
import { onLocalChanged, type Settings } from "./settingsCore";

type Stored = { pack: ThemePack; source: string; allowCss: boolean; revision?: string };
const revision = (value: Stored | null) => value?.revision ?? JSON.stringify(value);
export type ThemePackUiOpts = {
  embedded: boolean;
  signal: AbortSignal;
  toast: (msg: string) => void;
  settings: () => Settings;
};

const CSS = `
.tp [hidden]{display:none!important}
.tp{display:grid;gap:12px;padding:14px 16px 16px;border-bottom:1px solid var(--line,var(--rx-line))}
.tp h3{margin:0;font-size:15px;font-weight:700}
.tp p{margin:0}
.tp-mut{color:var(--mut,var(--rx-text-muted));font-size:13px}
.tp-active{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;font-size:13.5px}
.tp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}
.tp-card{display:grid;gap:6px;align-content:start;padding:10px;border:1px solid var(--line,var(--rx-line));border-radius:var(--rx-r2,8px);background:var(--card,var(--rx-surface-1))}
.tp-card[aria-current="true"]{border-color:var(--fg,var(--rx-text-strong))}
.tp-card b{font-size:13.5px}
.tp-card span{font-size:12.5px;color:var(--mut,var(--rx-text-muted))}
.tp-sw{display:flex;height:22px;border-radius:var(--rx-r1,6px);overflow:hidden;border:1px solid var(--line,var(--rx-line))}
.tp-sw i{flex:1}
.tp-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.tp textarea{width:100%;min-height:120px;font:12px/1.4 ui-monospace,Consolas,monospace;box-sizing:border-box}
.tp-prev{display:grid;gap:10px;padding:12px;border:1px solid var(--line,var(--rx-line));border-radius:var(--rx-r2,8px)}
.tp-mock{display:grid;grid-template-columns:70px 1fr;grid-template-rows:26px auto;border-radius:var(--rx-r1,6px);overflow:hidden;border:1px solid var(--line,var(--rx-line));min-height:150px;font-size:12.5px}
.tp-mock>.tp-top{grid-column:1/3;display:flex;align-items:center;gap:10px;padding:0 10px;font-weight:700}
.tp-mock>.tp-side{padding:8px;display:grid;gap:6px;align-content:start}
.tp-mock>.tp-main{padding:10px;display:grid;gap:8px;align-content:start}
.tp-mock .tp-box{padding:8px;display:grid;gap:4px}
.tp-mock .tp-btns{display:flex;gap:6px;align-items:center}
.tp-mock .tp-btns i{font-style:normal;padding:3px 10px;font-weight:600}
.tp-notes{margin:0;padding-left:18px;font-size:12.5px;display:grid;gap:2px}
.tp-warn{color:var(--rx-warn)}
.tp-chk{display:flex;gap:8px;align-items:flex-start;font-size:13px}
`;

const val = (pal: Record<string, string>, mode: "light" | "dark", k: string) => {
  const d = mode === "dark" ? COLOR_TOKENS[k].dark : COLOR_TOKENS[k].light;
  return pal[k] ?? (d.startsWith("(") ? "" : d);
};

/** A small picture of a page in the pack's colours (no images, no CSS of the pack: just its colour values on inline styles). */
function mock(pack: ThemePack, mode: "light" | "dark"): HTMLElement {
  const pal = mode === "dark" && pack.mode === "both" ? pack.darkColors ?? {} : pack.colors;
  const v = (k: string) => val(pal, mode, k);
  const font = pack.fonts.body ? { fontFamily: pack.fonts.body } : {};
  const r = pack.sizes.radius != null ? `${pack.sizes.radius}px` : "8px";
  const line = (w: string, c: string) => h("i", { style: { display: "block", height: "6px", width: w, background: c, borderRadius: "3px" } });
  return h("div", { class: "tp-mock", "aria-hidden": "true", style: { background: v("background"), color: v("textStrong"), ...font } },
    h("div", { class: "tp-top", style: { background: v("topBar"), color: v("topBarText") || v("textStrong") } }, pack.name),
    h("div", { class: "tp-side", style: { background: v("sidebar") || v("surfaceInset"), color: v("sidebarText") || v("textStrong") } }, ["Home", "Profile", "Friends"].map((x) => h("span", null, x))),
    h("div", { class: "tp-main" },
      h("div", { class: "tp-box", style: { background: v("card") && v("card") !== "transparent" ? v("card") : v("surface"), borderRadius: r, border: `1px solid ${v("border")}` } },
        h("b", { style: pack.fonts.heading ? { fontFamily: pack.fonts.heading } : {} }, "Heading"),
        h("span", { style: { color: v("text") } }, "Body text on a panel."),
        h("span", { style: { color: v("textMuted") } }, "Muted · 2 days ago"),
        h("span", { style: { color: v("link") } }, "A link")),
      h("div", { class: "tp-btns" },
        h("i", { style: { background: v("accent"), color: v("accentText"), borderRadius: r } }, "Play"),
        h("i", { style: { background: v("button"), color: v("buttonText"), borderRadius: r } }, "Follow"),
        h("i", { style: { background: v("input"), color: v("textMuted"), border: `1px solid ${v("inputBorder")}`, borderRadius: r, fontWeight: "400" } }, "Search")),
      line("70%", v("textMuted")), line("45%", v("border"))));
}

const swatches = (p: Record<string, unknown>) => {
  const c = (p.colors ?? {}) as Record<string, string>;
  return h("div", { class: "tp-sw", "aria-hidden": "true" }, ["background", "surface", "topBar", "accent", "textStrong"].map((k) => h("i", { style: { background: c[k] ?? "transparent" } })));
};

/** Families the Font setting uses (content/global.ts), for "Export current look". */
const FONT_FAMILY: Record<string, string> = { system: "system-ui, -apple-system, \"Segoe UI\", sans-serif", verdana: "Verdana, Tahoma, \"Segoe UI\", sans-serif", mono: "ui-monospace, Consolas, monospace" };
const RADIUS: Record<string, number> = { square: 0, sharp: 2, round: 18 };

/** The current look as a pack: the active pack (if any) with the user's Appearance settings laid over it. */
export function exportPack(s: Settings, active: ThemePack | null): { pack: Record<string, unknown>; note: string } {
  const p: Record<string, unknown> = active ? JSON.parse(JSON.stringify(active)) : { roxtraTheme: 1, name: "My ROXTRA look", author: "", version: "1.0", mode: "both", colors: {}, sizes: {}, fonts: {}, images: {}, icons: {} };
  const colors = p.colors as Record<string, string>, sizes = p.sizes as Record<string, number>, fonts = p.fonts as Record<string, string>;
  let note = "";
  if (s["theme.amoled"] === true && !active) { p.mode = "dark"; Object.assign(colors, { background: "#000000", surface: "#0a0a0b", surfaceRaised: "#101012", surfaceInset: "#18181b", topBar: "#000000" }); }
  if (s["theme.accentOn"] === true && typeof s["theme.accent"] === "string" && /^#[0-9a-f]{6}$/i.test(s["theme.accent"])) {
    colors.accent = s["theme.accent"]; colors.accentText = "#ffffff";
    if (p.mode === "both") p.darkColors = { ...((p.darkColors as Record<string, string>) ?? {}), accent: s["theme.accent"], accentText: "#ffffff" };
  }
  const f = FONT_FAMILY[String(s["theme.font"])]; if (f) fonts.body = f;
  const r = RADIUS[String(s["theme.roundness"])]; if (r != null) sizes.radius = r;
  const w = Number(s["layout.width"]); if (w && w !== 100) sizes.pageWidth = Math.min(1800, Math.max(900, Math.round(1040 * w / 100)));
  const custom = s["adv.customCss"];
  if (typeof custom === "string" && custom.trim()) {
    const why = checkCss(custom);
    if (why.length) note = "Your Custom CSS was left out: " + why[0] + ".";
    else p.css = (typeof p.css === "string" && p.css ? p.css + "\n" : "") + custom;
  }
  return { pack: p, note };
}

export function themePackPanel(o: ThemePackUiOpts): HTMLElement {
  const trusted = (e: Event) => !o.embedded || e.isTrusted;
  let active: Stored | null = null;

  const activeEl = h("div", { class: "tp-active", role: "status", "aria-live": "polite" });
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true }) as HTMLInputElement;
  const paste = h("textarea", { hidden: true, spellcheck: false, "aria-label": "Theme pack JSON", placeholder: "{ \"roxtraTheme\": 1, \"name\": \"...\", ... }" }) as HTMLTextAreaElement;
  const checkBtn = h("button", { type: "button", class: "btn", hidden: true, onclick: (e: Event) => {
    if (trusted(e)) check(paste.value, "import");
  } }, "Check this pack") as HTMLButtonElement;
  const prev = h("div", { class: "tp-prev", hidden: true, "aria-label": "Theme pack preview" });
  const cards = new Map<string, HTMLElement>();

  const grid = h("div", { class: "tp-grid" }, BUILTIN_PACKS.map((b) => {
    const card = h("div", { class: "tp-card" }, swatches(b.pack), h("b", null, String(b.pack.name)), h("span", null, b.blurb),
      h("div", { class: "tp-row" }, h("button", { type: "button", class: "btn", onclick: () => check(b.pack, "builtin:" + b.id) }, "Preview")));
    cards.set("builtin:" + b.id, card);
    return card;
  }));

  function showActive(value: Stored | null) {
    active = value;
    exportBtn.disabled = false;
    for (const [id, c] of cards) c.setAttribute("aria-current", String(active?.source === id));
    if (!active) { activeEl.replaceChildren(h("span", null, "No theme pack: Roblox's own look.")); return; }
    const remove = changeTheme();
    const mode = active.pack.mode;
    activeEl.replaceChildren(h("span", null, "Active: ", h("b", null, active.pack.name), ` by ${active.pack.author}${active.allowCss && active.pack.css ? " (with its extra CSS)" : ""}`),
      h("button", { type: "button", class: "btn", onclick: () => void creator(active?.pack ?? null) }, "Edit in creator"),
      h("button", { type: "button", class: "btn", onclick: async (e: Event) => {
        if (trusted(e) && await remove(null)) o.toast(mode !== "both" ? "Theme pack removed. Reload Roblox tabs to get your own light/dark mode back." : "Theme pack removed");
      } }, "Remove"));
  }

  function check(input: unknown, source: string) {
    const r = validatePack(input);
    prev.hidden = false;
    if (!r.pack) {
      prev.replaceChildren(h("b", null, "This pack can't be used"), h("ul", { class: "tp-notes" }, r.errors.map((e) => h("li", null, e))),
        h("div", { class: "tp-row" }, h("button", { type: "button", class: "btn", onclick: close }, "Close")));
      prev.scrollIntoView({ block: "nearest" });
      return;
    }
    const p = r.pack;
    const save = changeTheme();
    const builtin = source.startsWith("builtin:");
    const cssBox = p.css && !builtin && !o.embedded ? h("input", { type: "checkbox" }) as HTMLInputElement : null;
    const n = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
    const counts = [n(Object.keys(p.colors).length + Object.keys(p.darkColors ?? {}).length, "colour"), n(Object.keys(p.images).length, "image"), n(Object.keys(p.icons).length, "icon"),
      p.fonts.body || p.fonts.heading ? "fonts" : "", p.css ? "extra CSS" : ""].filter(Boolean).join(" · ");
    prev.replaceChildren(...[
      h("div", null, h("b", null, p.name), ` v${p.version} by ${p.author} · ${p.mode === "both" ? "light and dark" : p.mode + " only"}`, h("div", { class: "tp-mut" }, p.description ?? "", p.description ? " " : "", counts)),
      p.mode === "both" ? h("div", { class: "tp-row" }, mock(p, "light"), mock(p, "dark")) : mock(p, p.mode),
      r.warnings.length ? h("ul", { class: "tp-notes" }, r.warnings.map((w) => h("li", { class: /below the 4.5/.test(w) ? "tp-warn" : "" }, w))) : null,
      p.mode !== "both" ? h("p", { class: "tp-mut" }, `This pack is ${p.mode} only: it switches Roblox to ${p.mode} mode while it is on.`) : null,
      p.css && !builtin && o.embedded ? h("p", { class: "tp-warn" }, "Extra CSS stays off here. Import in full Roxtra settings to include it.") : null,
      cssBox ? h("label", { class: "tp-chk" }, cssBox, h("span", null, "Also apply this pack's extra CSS. Only if you trust whoever made it: CSS can hide or move things on Roblox pages (never ROXTRA's own panels; external files and links are blocked).")) : null,
      h("div", { class: "tp-row" },
        h("button", { type: "button", class: "pri", onclick: (e: Event) => {
          if (trusted(e)) void apply(save, p, source, !!cssBox?.checked);
        } }, "Apply"),
        h("button", { type: "button", class: "btn", onclick: close }, "Cancel"))].filter((x): x is HTMLElement => !!x));
    prev.scrollIntoView({ block: "nearest" });
  }
  function close() { prev.hidden = true; prev.replaceChildren(); }

  // Theme creator (shared/themeCreatorUi.ts, built as content/themecreator-ui.js): loaded on the first click, so this panel stays small.
  const creatorHost = h("div", { hidden: true });
  let loadingCreator = false;
  async function creator(start: ThemePack | null) {
    if (loadingCreator) return;
    if (!creatorHost.hidden) {
      creatorHost.scrollIntoView({ block: "nearest" });
      o.toast("Close the open theme before starting another.");
      return;
    }
    if (o.embedded && start?.css && active?.allowCss) {
      o.toast("Edit this theme in full Roxtra settings to keep its extra CSS.");
      return;
    }
    loadingCreator = true;
    const approvedCss = !o.embedded && active?.allowCss ? start?.css : undefined;
    const save = changeTheme();
    try {
      const m = await import(/* @vite-ignore */ chrome.runtime.getURL("content/themecreator-ui.js")) as typeof import("./themeCreatorUi");
      const mode = o.settings()["theme.creatorMode"] === "classic" ? "classic" : "visual";
      const shut = () => { creatorHost.hidden = true; creatorHost.replaceChildren(); };
      creatorHost.replaceChildren(m.openCreator({ start, mode, embedded: o.embedded, toast: o.toast, close: shut,
        apply: (p) => apply(save, p, "creator", !!p.css && p.css === approvedCss) }));
      creatorHost.hidden = false; close();
      creatorHost.scrollIntoView({ block: "nearest" });
    } catch { o.toast("Could not open the theme creator (reload the page)"); }
    finally { loadingCreator = false; }
  }

  // Remember which theme the user saw when opening a preview, editor or Remove button.
  function changeTheme() {
    let expected = revision(active);
    let saving = false;
    return async (next: Stored | null) => {
      if (saving) return false;
      saving = true;
      let port: chrome.runtime.Port | undefined;
      try {
        const lock = port = chrome.runtime.connect({ name: "rx-theme-write" });
        await new Promise<void>((resolve, reject) => {
          lock.onMessage.addListener(() => resolve());
          lock.onDisconnect.addListener(() => reject(chrome.runtime.lastError));
        });
        const current = await readTheme();
        if (revision(current) !== expected) {
          expected = revision(current);
          showActive(current);
          o.toast("The active theme changed. Review it and try again.");
          return false;
        }
        if (next) await chrome.storage.local.set({ [PACK_CSS_KEY]: storedCss(next.pack, next.allowCss), [PACK_KEY]: next });
        else await chrome.storage.local.remove([PACK_CSS_KEY, PACK_KEY]);
        expected = revision(next);
        showActive(next);
        return true;
      } catch {
        o.toast(next ? "Could not save the theme pack" : "Could not remove the theme pack");
        return false;
      } finally { saving = false; port?.disconnect(); }
    };
  }

  async function apply(save: ReturnType<typeof changeTheme>, pack: ThemePack, source: string, approved: boolean) {
    const allowCss = source.startsWith("builtin:") || (!o.embedded && approved);
    if (!await save({ pack, source, allowCss, revision: crypto.randomUUID() })) return false;
    if (source !== "creator") close();
    paste.hidden = checkBtn.hidden = true;
    o.toast(`${pack.name} applied to Roblox`);
    return true;
  }

  file.addEventListener("change", async e => {
    if (!trusted(e)) return;
    const f = file.files?.[0]; file.value = "";
    if (!f) return;
    if (f.size > 1_100_000) { o.toast("That file is too big for a theme pack"); return; }
    check(await f.text(), "import");
  });
  const exportBtn = h("button", { type: "button", class: "btn", disabled: true, title: "Save the active pack with your Appearance settings as a theme pack file", onclick: (e: Event) => {
    if (!trusted(e) || exportBtn.disabled) return;
    const { pack, note } = exportPack(o.settings(), active?.pack ?? null);
    const url = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" }));
    h("a", { href: url, download: "roxtra-theme.json" }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    o.toast(note || "Theme pack saved");
  } }, "Export current look");

  const panel = h("section", { class: "tp", id: "rx-themepacks", "aria-labelledby": "rx-tp-h" },
    h("style", null, CSS),
    h("h3", { id: "rx-tp-h" }, "Theme packs"),
    h("p", { class: "tp-mut" }, "Re-colour all of Roblox with one file: backgrounds, bars, buttons, text, images and icons. To make your own, give THEMING.md (in the ROXTRA folder, docs) to any AI chat and ask for \"a ROXTRA theme pack that looks like ...\", then import the file it gives you. Packs are checked before use; nothing is downloaded."),
    activeEl, grid,
    h("div", { class: "tp-row" },
      h("button", { type: "button", class: "btn", onclick: () => void creator(null) }, "Create a theme"),
      h("button", { type: "button", class: "btn", onclick: () => file.click() }, "Import file"),
      h("button", { type: "button", class: "btn", onclick: () => { paste.hidden = checkBtn.hidden = !paste.hidden; if (!paste.hidden) paste.focus(); } }, "Paste JSON"),
      exportBtn, file),
    paste, h("div", { class: "tp-row" }, checkBtn), prev, creatorHost);

  async function readTheme(): Promise<Stored | null> {
    const s = (await chrome.storage.local.get(PACK_KEY))[PACK_KEY] as Stored | undefined;
    return s?.pack ? s : null;
  }
  const stop = onLocalChanged(changes => {
    if (changes[PACK_KEY]) showActive((changes[PACK_KEY].newValue as Stored) ?? null);
  });
  o.signal.addEventListener("abort", stop, { once: true });
  async function loadTheme() {
    try {
      const value = await readTheme();
      if (exportBtn.disabled) showActive(value); // a storage event may have arrived first
    } catch {
      if (!exportBtn.disabled) return;
      activeEl.replaceChildren(h("span", null, "Could not load the active theme."),
        h("button", { type: "button", class: "btn", onclick: (e: Event) => {
          if (trusted(e)) void loadTheme();
        } }, "Try again"));
    }
  }
  void loadTheme();
  return panel;
}
