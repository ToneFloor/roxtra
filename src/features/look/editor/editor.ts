// The Layout editor: a side panel next to the page it changes. Opened from the gear menu and from "Customize Home" (openLayout).
import { h, report, setting, watchSettings, type SettingId } from "../../../core";
import { saveSettings } from "../../../core/settings/save";
import { button, EASE, icon, iconButton, MS, run, type Child, type Dialog } from "../../../ui";
import { disclosure, reorder, tabs } from "../../../ui/flow.shared";
import { textField, toggle } from "../../../ui/forms.shared";
import { iClose, iGrip } from "../../../ui/icons";
import { sortable } from "../../../ui/list.shared";
import { copy, toast, undoable } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { addLink, emptyList, emptyLayout, exportLayout, importLayout, normalizeLayout, removeLink, type Entry, type LayoutCfg, type ListCfg, type Region } from "../layout/model";
import { watchLayout, type LayoutTab } from "../public";
import { MENU } from "../shapes";
import { door } from "../door.shared";
import { away, entries, liveItems, moved, shown } from "./lists";
import { editLayout, undoLayout } from "./store";

const NAMES: Readonly<Record<Region, string>> = { sidebar: "Sidebar", topbar: "Top bar", home: "Home" };
const RETRO: readonly (readonly [SettingId & `retro.${string}`, string])[] = [["retro.header", "Classic blue top bar"], ["retro.flat", "Flat bordered buttons"], ["retro.compact", "Tighter spacing"]];
const CSS = `
.rows{list-style:none;margin:0 -8px;padding:0}
.row{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 8px;border-radius:var(--rx-r2);background:var(--rx-surface-1)}
.row>span:first-child{display:grid;place-items:center;width:28px;height:32px;margin-left:-4px;color:var(--rx-text-muted);border-radius:var(--rx-r1)}
.row>b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row.off>b{color:var(--rx-text-muted);font-weight:400}
.note{margin:12px 0}
.stack{display:grid;gap:12px}
.bar{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.bar>:first-child:last-child{margin-left:-12px}
.line{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px}`;

/** Where Roblox's left menu ends; 0 when it is not on the screen. */
const menuEdge = (): number => Math.round(Math.max(0, ...["#left-navigation-container", MENU].map((s) => { const e = document.querySelector(s), r = e?.getBoundingClientRect(); return r && r.width > 40 && r.height > 100 && r.left > -8 && r.right < innerWidth / 2 && getComputedStyle(e!).visibility === "visible" ? r.right : 0; })));
type Editor = { show(tab: LayoutTab): void };
let opened: Promise<Editor> | null = null;
/** Open the editor on this tab, or go to the tab when it is open. */
export async function open(tab: LayoutTab): Promise<void> {
  if (opened) return (await opened).show(tab);
  opened = editor(tab);
  try { await opened; } catch { opened = null; toast({ kind: "bad", text: "Couldn't read your saved layout. Try again." }); }
}

async function editor(tab: LayoutTab): Promise<Editor> {
  const life = new AbortController(), undo = (run: () => void) => life.signal.addEventListener("abort", run, { once: true });
  let cfg = emptyLayout(), redraw = () => {};
  const failed = (e: unknown) => { toast({ kind: "bad", text: e instanceof Error && e.message ? e.message : "Couldn't save this change." }); throw e; };
  const quiet = (p: Promise<unknown>) => p.then(() => {}, () => {}); // the message was shown already
  /** Save an edit. With `said`: tell it, with a way back. `order`: the "home.order" that goes with it. */
  const edit = async (change: (now: LayoutCfg) => Partial<LayoutCfg> | null, said?: string, order?: boolean): Promise<void> => {
    const was = setting("home.order"), put = async (v: boolean) => { if (order !== undefined) await saveSettings({ "home.order": v }).catch(failed); };
    await put(order === true);
    const done = await editLayout(change).catch(failed);
    if (said && done) undoable(said, () => void quiet(undoLayout(done).catch(failed).then((ok) => ok ? put(was) : void toast({ text: "The layout changed again since, so nothing was undone" }))));
  };

  function listTab(r: Region): Child {
    let live = liveItems(r), listed: boolean | null = null;
    const box = h("div"), list = h("ul", { class: "rows", "aria-label": NAMES[r] }), rows = new Map<string, { el: HTMLElement; show(e: Entry): void }>(), rest = h("p", { class: "note muted small", role: "status" });
    const row = (e: Entry) => {
      const on = toggle({ label: `Show ${e.label}`, hideLabel: true, checked: !e.hidden, onChange: (v) => r === "home" && e.key === "event" ? saveSettings({ "home.hideEvent": !v }).catch(failed) : edit((now) => ({ [r]: shown(r, now, live, setting, e.key, v) })) });
      const el = h("li", { class: "row", "data-key": e.key }, h("span", { class: "grip", role: "button", tabindex: 0, "aria-label": `Move ${e.label}` }, icon(iGrip)), h("b", { title: e.url }, e.label),
        e.url ? iconButton({ icon: iClose, label: `Remove ${e.label}`, size: "s", onPress: () => quiet(edit((now) => ({ [r]: removeLink(now[r], e.key) }), `Removed ${e.label}`)) }).el : null, on.el);
      return { el, show: (x: Entry) => { on.set({ checked: !x.hidden }); el.classList.toggle("off", x.hidden); } };
    };
    const draw = () => {
      const want = entries(r, cfg, live, setting), keys = new Set(want.map((e) => e.key)), left = away(r, cfg, live);
      for (const k of [...rows.keys()]) if (!keys.has(k)) rows.delete(k);
      for (const e of want) { if (!rows.has(e.key)) rows.set(e.key, row(e)); rows.get(e.key)!.show(e); }
      const els = want.map((e) => rows.get(e.key)!.el), now = [...list.children].filter((c) => !c.hasAttribute("data-rx-leaving"));
      if (els.length !== now.length || els.some((el, i) => el !== now[i])) void reorder(list, () => { for (const el of now) if (!els.includes(el as HTMLLIElement)) el.remove(); list.append(...els); });
      rest.textContent = left ? `${left} saved ${left === 1 ? "row is" : "rows are"} not on this page right now. ${left === 1 ? "It keeps its" : "They keep their"} place.` : "";
      rest.hidden = !left;
      const some = live.length > 0;
      if (some === listed) return;
      listed = some;
      box.replaceChildren(h("div", null, h("p", { class: `note${some ? " muted" : ""}` }, some ? "Drag to arrange. Switch off to hide."
        : r === "home" ? "Open the Home page to arrange its sections. Your saved layout is kept." : `This page has no ${NAMES[r].toLowerCase()} to arrange. You may need to log in. Your saved layout is kept.`),
        ...some ? [list, rest, form] : [], resets));
    };
    sortable(list, { grip: ".grip", signal: life.signal, label: (el) => el.querySelector("b")?.textContent ?? "", onMove: (_, to) => {
      const order = [...list.children].filter((c) => !c.hasAttribute("data-rx-leaving")).map((c) => c.getAttribute("data-key")!), key = order[to]; // the row is there already
      if (key) void quiet(edit((now) => { const next = moved(r, now, live, setting, key, order[to + 1] ?? null); return next && { [r]: next }; }).finally(draw));
    } });
    const form = r === "home" ? null : linkForm(r), reset = (order: boolean, said: string) => quiet(edit(() => ({ [r]: emptyList() }), said, r === "home" ? order : undefined));
    const resets = h("div", { class: "bar" }, button({ label: r === "home" ? "Roblox order" : `Reset ${NAMES[r].toLowerCase()}`, kind: "quiet", size: "s", onPress: async () => {
      const n = cfg[r].links.length;
      if (n && !await confirm({ signal: life.signal, title: `Reset the ${NAMES[r].toLowerCase()}?`, body: `It goes back to Roblox's own layout. The ${n === 1 ? "link" : `${n} links`} you added ${n === 1 ? "goes" : "go"} too.`, confirm: "Reset", danger: true })) return;
      await reset(false, r === "home" ? "Home is back in Roblox's order" : `${NAMES[r]} is back to Roblox's`);
    } }).el,
      r === "home" ? button({ label: "ROXTRA order", kind: "quiet", size: "s", onPress: () => reset(true, "Friends, Continue and Favorites come first") }).el : null);
    redraw = () => { const fresh = liveItems(r); if (fresh.length) live = fresh; draw(); };
    draw();
    return box;
  }

  function linkForm(r: "sidebar" | "topbar"): HTMLElement {
    const add = () => {
      const label = name.input.value, at = url.input.value;
      let error: string | undefined;
      return quiet(edit((now) => { const done: { list: ListCfg; error?: string } = addLink(now[r], label, at); error = done.error; return error ? null : { [r]: done.list }; }).then(() => {
        if (name.input.value !== label || url.input.value !== at) return; // the next one is being typed
        url.set(error ? { error } : { error: null, value: "" });
        if (!error) { name.set({ value: "" }); name.input.focus(); }
      }));
    };
    const name = textField({ label: "Link name", maxLength: 40, onSubmit: add }), url = textField({ label: "Link address", placeholder: "/trades", onSubmit: add });
    return disclosure({ label: "Add your own link", body: h("div", { class: "stack" }, name.el, url.el, h("div", null, button({ label: "Add link", kind: "primary", size: "s", onPress: add }).el)) }).el;
  }

  function moreTab(): Child {
    const switches = RETRO.map(([id, label]) => ({ id, t: toggle({ label, checked: setting(id), onChange: (v) => saveSettings({ [id]: v }).catch(failed) }) }));
    redraw = () => { for (const { id, t } of switches) t.set({ checked: setting(id) }); };
    const text = textField({ label: "Layout as text", rows: 6 });
    const out = button({ label: "Copy my layout", size: "s", onPress: async () => { const t = exportLayout(cfg); text.set({ value: t, error: null }); if (!await copy(t, out)) { text.input.focus(); text.input.select(); } } });
    const load = button({ label: "Import", kind: "primary", size: "s", onPress: () => { const { cfg: next, error } = importLayout(text.input.value); text.set({ error: error ?? null }); if (next) void quiet(edit(() => next, "Layout imported")); } });
    const all = button({ label: "Reset all", kind: "danger", size: "s", onPress: () => void confirm({ signal: life.signal, title: "Reset your whole layout?", body: "The sidebar, the top bar and Home go back to Roblox's own layout. Your own links go too.", confirm: "Reset", danger: true })
      .then((yes) => { if (yes) void quiet(edit(() => normalizeLayout(null), "Layout reset", false)); }) });
    return [h("h3", null, "Retro touches"), ...switches.map(({ t }) => h("div", { class: "line" }, t.el)),
      disclosure({ label: "Copy or import a layout", body: h("div", { class: "stack" }, text.el, h("div", { class: "bar" }, out.el, load.el)) }).el, h("div", { class: "bar" }, all.el)];
  }

  /** The panel opens at the left edge, on top of the menu. To arrange the menu you have to see it: then the panel stands next to it, when there is room. */
  let box: Dialog | null = null;
  const beside = (slide: boolean) => {
    if (!box || box.el.style.left) return;
    const x = menuEdge();
    if (!x || x + 420 > innerWidth) return;
    box.el.style.left = `${x}px`;
    if (slide) void run([{ el: box.el, from: { x: -x }, ms: MS.slow, ease: EASE.enter }]);
  };
  door.nav?.().catch((e) => report("layout", e)); // so the very first move already glides
  await watchLayout({ undo, signal: life.signal }, (raw) => { cfg = normalizeLayout(raw); redraw(); });
  const pages = tabs<LayoutTab>({ label: "Layout", value: tab, tabs: [{ value: "sidebar", label: "Sidebar" }, { value: "topbar", label: "Top bar" }, { value: "home", label: "Home" }, { value: "more", label: "More" }],
    panel: (v) => { if (v === "sidebar") beside(true); return h("div", null, ...[v === "more" ? moreTab() : listTab(v)].flat() as Child[] as Node[]); } });
  box = openDialog({ title: tab === "home" ? "Customize Home" : "Layout", at: "side", css: CSS, body: pages.el, onClose: () => { opened = null; life.abort(); } });
  box.root.host.id = "rx-lay";
  box.el.addEventListener("pointerenter", () => redraw()); // it stays open while the user walks on to another page
  if (tab === "sidebar") beside(false);
  undo(watchSettings((moved) => { if (!setting("layout.editor")) box?.close(); else if (["home.order", "home.hideEvent", ...RETRO.map(([id]) => id)].some(moved)) redraw(); }));
  return { show: (to) => { pages.set({ value: to }); redraw(); } }; // also on the same tab: Roblox may have added a section
}
