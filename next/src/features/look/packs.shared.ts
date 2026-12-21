// "Theme packs" for the Appearance settings: pick, import, look, apply, take off, export, create. For `settings-ui`:
//   root.box.append(themePacks({ get, signal, embedded }))       inside a mount() box, once the user opens it. This file loads the pack format, so import it late.
// A pack comes from a stranger: validatePack() rebuilds it first, and its own CSS stays off until the user ticks the box, which only our own page offers.
import { h } from "../../core";
import { button, use } from "../../ui";
import { badge, card, collapse, disclosure, swap } from "../../ui/flow.shared";
import { checkbox, textField } from "../../ui/forms.shared";
import { toast } from "../../ui/toast.shared";
import { openCreator } from "./pack/creator";
import { exportLook } from "./pack/current";
import { BUILTIN_PACKS, isLow, PACK_KEY, validatePack, type ThemePack } from "./pack/pack.shared";
import { picture } from "./pack/picture";
import { Changed, readWorn, wear, wornFrom, type Worn } from "./pack/store";
import type { Get } from "./streamer/parts";

export interface ThemePacksOptions { get: Get; signal: AbortSignal; /** Inside Roblox's page: a pack's own CSS can't be allowed there. */ embedded: boolean }

const MAX_FILE = 1_100_000;
const CSS = `
.pp{display:grid;gap:20px}.pp .k-pane{display:grid;gap:20px}
.pp-now{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;min-height:40px}.pp-now>p{flex:1;min-width:180px}
.pp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.pp-grid .k-cd{display:grid;gap:8px;align-content:start}
.pp-grid header{display:flex;align-items:center;justify-content:space-between;gap:8px}
.pp-sw{display:flex;height:28px;overflow:hidden;border-radius:var(--rx-r1);box-shadow:0 0 0 1px var(--rx-line)}.pp-sw>i{flex:1}
.pp-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.pp-tools{margin-left:-12px}
.pp-pics{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.pp-pics>div{container-type:inline-size;max-width:560px}
.pp-look>.k-pane:not(:empty){padding-bottom:20px}
.pp-paste{display:grid;gap:12px;justify-items:start}.pp-paste>:first-child{width:100%}
.pp-warn{color:var(--rx-warn)}.pp ul{display:grid;gap:4px}`;

const count = (n: number, one: string) => n ? `${n} ${one}${n === 1 ? "" : "s"}` : "";
const swatches = (c: Record<string, unknown>) => h("div", { class: "pp-sw", "aria-hidden": "true" }, ...["background", "surface", "topBar", "accent", "textStrong"].map((k) => h("i", { style: { background: String(c[k] ?? "transparent") } })));
function download(file: Record<string, unknown>): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
  h("a", { href: url, download: "roxtra-theme.json" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function themePacks(o: ThemePacksOptions): HTMLElement {
  use(CSS);
  let worn: Worn | null = null, known = false;
  const el = h("section", { class: "pp", id: "rx-themepacks", "aria-label": "Theme packs" }), status = h("div", { class: "pp-now", role: "status" }), look = h("div", { class: "pp-look" });
  const bad = (text: string) => toast({ kind: "bad", text });

  /** Save over the theme the user was looking at (`seen`). Says what went wrong and answers false. */
  async function save(seen: Worn | null, next: Worn | null, said: string): Promise<boolean> {
    try { await wear(seen, next); } catch (e) {
      if (e instanceof Changed) show(e.now);
      bad(e instanceof Changed ? e.message : next ? "Could not save the theme pack." : "Could not remove the theme pack.");
      return false;
    }
    show(next);
    toast({ text: said, action: { label: "Undo", onPress: () => void save(next, seen, seen ? `${seen.pack.name} is back.` : "Back to Roblox's own look.") } });
    return true;
  }
  const put = (seen: Worn | null, pack: ThemePack, source: string, allowCss: boolean) =>
    save(seen, { pack, source, allowCss, revision: crypto.randomUUID() }, `${pack.name} is on.`);

  // ── what is on, and the four that come with ROXTRA ──
  const cards = BUILTIN_PACKS.map((b) => {
    const on = badge("On", { tone: "good", dot: true }), source = `builtin:${b.id}`, name = String(b.pack.name);
    const c = card({ label: `Look at ${name}`, onPress: () => check(b.pack, source), body: [swatches(b.pack.colors as Record<string, unknown>), h("header", null, h("h3", null, name), on), h("p", { class: "small muted" }, b.blurb)] });
    return { el: c, show: () => { const is = worn?.source === source; on.hidden = !is; if (is) c.setAttribute("aria-current", "true"); else c.removeAttribute("aria-current"); } };
  });
  function show(now: Worn | null): void {
    worn = now; known = true;
    exporter.set({ disabled: false });
    for (const c of cards) c.show();
    status.replaceChildren(now ? h("p", null, h("b", null, now.pack.name), ` by ${now.pack.author} is on${now.allowCss && now.pack.css && !now.source.startsWith("builtin:") ? ", with its own CSS" : ""}.`) : h("p", { class: "muted" }, "No theme pack: Roblox's own look."),
      ...(now ? [button({ label: "Edit", size: "s", onPress: () => create(now) }).el,
        button({ label: "Take off", size: "s", kind: "quiet", onPress: () => void save(now, null, now.pack.mode === "both" ? "Theme pack taken off." : "Theme pack taken off. Reload Roblox tabs if they keep the wrong light or dark mode.") }).el] : []));
  }

  // ── a pack before it is on ──
  function check(input: unknown, source: string): void {
    const seen = worn, r = validatePack(input), close = () => void swap(look, []), p = r.pack;
    if (!p) {
      void swap(look, [h("h3", null, "This pack can't be used"), h("ul", { class: "small" }, ...r.errors.map((e) => h("li", null, e))), h("div", { class: "pp-row" }, button({ label: "Close", onPress: close }).el)], { from: "up" });
    } else {
      const ours = source.startsWith("builtin:"), low = r.warnings.filter(isLow), parts = [count(Object.keys(p.colors).length + Object.keys(p.darkColors ?? {}).length, "colour"), count(Object.keys(p.images).length, "picture"), count(Object.keys(p.icons).length, "icon"), p.fonts.body || p.fonts.heading ? "fonts" : "", p.css ? "its own CSS" : ""];
      let css = ours;
      const ask = p.css && !ours && !o.embedded ? checkbox({ label: "Also use this pack's own CSS", onChange: (on) => { css = on; } }) : null;
      const go = button({ label: "Apply", kind: "primary", onPress: () => { go.set({ busy: true }); void put(seen, p, source, css && !(o.embedded && !ours)).then((ok) => { if (ok) { close(); void collapse(paste, false); } }).finally(() => go.set({ busy: false })); } });
      void swap(look, [
        h("div", null, h("h3", null, p.name), h("p", { class: "small muted" }, `Version ${p.version} by ${p.author}. ${p.mode === "both" ? "Light and dark" : p.mode === "light" ? "Light only: Roblox goes light while it is on" : "Dark only: Roblox goes dark while it is on"}. ${parts.filter(Boolean).join(", ")}.`), p.description ? h("p", null, p.description) : null),
        h("div", { class: "pp-pics" }, ...(p.mode === "both" ? ["light", "dark"] as const : [p.mode]).map((m) => h("div", { "aria-hidden": "true" }, picture(p, m).el))),
        r.warnings.length ? disclosure({ label: `${count(r.warnings.length, "note")}${low.length ? `, ${low.length} about text that is hard to read` : ""}`, body: () => h("ul", { class: "small" }, ...r.warnings.map((w) => h("li", { class: isLow(w) ? "pp-warn" : "" }, w))) }).el : null,
        ask ? h("div", null, ask.el, h("p", { class: "small muted" }, "Only if you trust who made it. CSS can hide or move things on Roblox pages. It never reaches ROXTRA's own windows, and it can't load anything from other sites.")) : null,
        p.css && !ours && o.embedded ? h("p", { class: "small pp-warn" }, "This pack's own CSS stays off here. Import it in the full ROXTRA settings to use it.") : null,
        h("div", { class: "pp-row" }, go.el, button({ label: "Cancel", kind: "quiet", onPress: close }).el),
      ], { from: "up" });
    }
    look.scrollIntoView({ block: "nearest" });
  }
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true });
  file.addEventListener("change", (e) => {
    const f = file.files?.[0];
    if (!e.isTrusted || !f) return;
    if (f.size > MAX_FILE) bad("That file is too big for a theme pack.");
    else f.text().then((t) => check(t, "import"), () => bad("Could not read that file."));
    file.value = "";
  });
  const json = textField({ label: "Theme pack", placeholder: "{ \"roxtraTheme\": 1, \"name\": \"...\", ... }", rows: 6 });
  const paste = h("div", { hidden: true }, h("div", { class: "pp-paste" }, json.el, button({ label: "Look at this pack", onPress: () => check(json.input.value, "import") }).el));

  // ── making one ──
  function create(from: Worn | null): void {
    const seen = worn, trusted = from?.allowCss === true ? from.pack.css : undefined;
    if (o.embedded && trusted && !from?.source.startsWith("builtin:")) { bad("Edit this theme in the full ROXTRA settings to keep its own CSS."); return; }
    let mine = seen;
    void swap(el, openCreator({ start: from?.pack ?? null, mode: o.get("theme.creatorMode") === "classic" ? "classic" : "visual", save: (f) => { download(f); toast({ text: "Theme pack saved." }); }, close: () => void swap(el, home, { from: "left" }),
      apply: async (p) => { const ok = await put(mine, p, "creator", !!p.css && p.css === trusted); mine = worn; return ok; } }), { from: "right" });
    el.scrollIntoView({ block: "nearest" });
  }

  const exporter = button({ label: "Export current look", kind: "quiet", disabled: true, onPress: () => { const { file: f, note } = exportLook(o.get, worn?.pack ?? null); download(f); toast({ text: note || "Theme pack saved." }); } });
  const home = h("div", { class: "pp" }, status, h("div", { class: "pp-grid" }, ...cards.map((c) => c.el)), h("div", null, look, h("div", { class: "pp-row pp-tools" }, button({ label: "Create a theme", kind: "quiet", onPress: () => create(null) }).el, button({ label: "Import a file", kind: "quiet", onPress: () => file.click() }).el,
      button({ label: "Paste a pack", kind: "quiet", onPress: () => { const open = !!paste.hidden; void collapse(paste, open); if (open) json.input.focus({ preventScroll: true }); } }).el, exporter.el, file)), paste,
    h("p", { class: "small muted" }, "To make one with an AI chat, give it THEMING.md from ROXTRA's docs folder and say what it should look like. Then import the file you get. Every pack is checked, and nothing is downloaded."));
  el.append(home);

  const changed = (c: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === "local" && c[PACK_KEY]) show(wornFrom(c[PACK_KEY].newValue)); };
  chrome.storage.onChanged.addListener(changed);
  o.signal.addEventListener("abort", () => chrome.storage.onChanged.removeListener(changed), { once: true });
  const read = (): void => void readWorn().then((w) => { if (!known) show(w); }, () => { // a change may have come in first
    if (!known) status.replaceChildren(h("p", null, "Could not read which theme is on."), button({ label: "Try again", size: "s", onPress: read }).el);
  });
  read();
  return el;
}
