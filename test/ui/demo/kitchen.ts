// Every component and every motion on one page.
import * as ui from "./all";
const { h } = ui;

const CSS = `.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(440px,1fr));gap:40px 48px;max-width:1240px;margin:0 auto;padding:40px 32px 96px}
section{min-width:0}section>h2{margin-bottom:4px}section>p{margin-bottom:16px;color:var(--rx-text-muted)}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:12px}.big{font:700 34px/40px var(--rx-font);color:var(--rx-text-strong)}
.item{display:flex;align-items:center;gap:12px;height:48px;padding:0 12px;border-radius:var(--rx-r2);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line);margin-bottom:8px}.item>.num{margin-left:auto}
.vb{height:248px;overflow:auto;scrollbar-width:thin;border-radius:var(--rx-r3);border:1px solid var(--rx-line);padding:8px}.vb .item{margin:0;height:100%}
.ics{display:grid;grid-template-columns:repeat(auto-fill,32px);gap:12px;color:var(--rx-text-strong)}.tile{display:grid;place-items:center;width:100px;height:100px;border-radius:12px;background:var(--rx-surface-3)}.cards{display:grid;grid-template-columns:1fr 1fr;gap:12px}.two{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:12px}`;

const part = (title: string, text: string, ...kids: ui.Child[]) => h("section", null, h("h2", null, title), h("p", null, text), ...kids);
const row = (...k: ui.Child[]) => h("div", { class: "row" }, ...k);

export function kitchen(host: HTMLElement): void {
  const root = ui.mount(host, { css: CSS }), { box, signal } = root;

  // buttons
  const work = ui.button({ label: "Save", onPress: () => { work.set({ busy: true }); setTimeout(() => work.set({ busy: false, label: "Saved", icon: ui.iCheck }), 1600); } });
  const fav = ui.iconButton({ icon: ui.iStar, label: "Favourite", pressed: false, onPress: () => { on = !on; fav.set({ pressed: on }); } }); let on = false;
  const chips = h("div", { class: "row" });
  const chip = (t: string, n: number, p = false) => { let v = p; const c = ui.chip({ label: t, count: n, pressed: v, onPress: () => { v = !v; c.set({ pressed: v }); } }); return c.el; };
  const tag = (t: string) => { const c = ui.chip({ label: t, onRemove: () => void ui.reorder(chips, () => c.el.remove()) }); return c.el; };
  chips.append(chip("Online", 12, true), chip("In a game", 5), tag("Roleplay"), tag("Obby"));

  // inputs
  const boxes = h("div", { class: "row" }, ui.checkbox({ label: "Hide full servers", checked: true, onChange() {} }).el, ui.checkbox({ label: "Friends only", onChange() {} }).el, ui.checkbox({ label: "Not available", disabled: true, onChange() {} }).el);
  const name = ui.textField({ label: "Label", placeholder: "Shown next to the account", onInput: (v) => name.set({ error: v.length > 12 ? "Use 12 characters or fewer" : null }) });

  // numbers and progress
  const num = ui.rollingNumber(12840), bar = ui.progress({ label: "Copying outfit", value: 0.35 });
  let v = 12840, p = 0.35;
  const bump = (d: number) => { v += d; num.set({ value: v }); };

  // list
  let people = Array.from({ length: 2000 }, (_, i) => ({ id: i, name: `Player ${i + 1}`, n: (i * 37) % 100 })), next = 2000;
  const scroller = h("div", { class: "vb" });
  const many = ui.list({ label: "Players", items: people, key: (x) => String(x.id), rowHeight: 48, gap: 8, scroller, signal, row: (x) => h("div", { class: "item" }, ui.avatar({ name: x.name, size: 28 }), h("b", null, x.name), h("span", { class: "muted num" }, `${x.n} ms`)) });
  scroller.append(many.el);

  // drag
  const order = h("div", { id: "order" }, ...["Home", "Charts", "Avatar", "Friends"].map((t) => h("div", { class: "item" }, ui.iconButton({ icon: ui.iGrip, label: `Move ${t}`, size: "s" }).el, h("b", null, t))));
  for (const g of order.querySelectorAll("button")) g.setAttribute("data-rx-grip", "");

  // loading to loaded
  const slot = h("div", { style: "min-height:112px" });
  const wait = () => h("div", { class: "row" }, ui.skeleton("circle", { width: 48 }), h("div", { style: "flex:1" }, ui.skeleton("text", { count: 3 })));
  const load = () => { void ui.swap(slot, wait()); setTimeout(() => void ui.swap(slot, h("div", { class: "row" }, ui.avatar({ name: "Mika", size: 48 }), h("div", null, h("h3", null, "Mika"), h("div", { class: "muted" }, "Playing Tower Climb"), h("div", { class: "muted" }, "Joined 3 minutes ago"))), { from: "down" }), 1200); };
  slot.append(wait());

  const card = (t: string) => { const c = ui.card({ label: `Open ${t}`, body: [h("h3", null, t), h("div", { class: "muted" }, "Press me: the window grows out of this card")], onPress: () => { const d = ui.openDialog({ title: t, from: c, body: h("p", null, "Closing sends it back into the card. Press Escape halfway and it turns round."), actions: [ui.button({ label: "Done", kind: "primary", onPress: () => d.close() }).el] }); } }); return c; };

  const more = ui.button({ label: "Menu", icon: ui.iMore, onPress: () => ui.openMenu(more.el, { label: "Server", items: [{ label: "Copy link", icon: ui.iLink, hint: "Ctrl C", onPress() {} }, { label: "Pin", icon: ui.iPin, checked: true, onPress() {} }, { label: "Show players", icon: ui.iPeople, disabled: true, onPress() {} }, "line", { label: "Forget", icon: ui.iTrash, danger: true, onPress() {} }] }) });
  const pop = ui.button({ label: "Popover", onPress: () => ui.openPopover(pop.el, { label: "Filter", body: [h("h3", null, "Players"), h("div", { style: "height:12px" }), ui.slider({ label: "At most", min: 1, max: 50, value: 20, onInput() {} }).el] }) });
  const tip = ui.button({ label: "Hover for a tip" }); ui.tooltip(tip.el, "Ping is measured by Roblox, not by you.");
  let sent = 0;

  type Sale = { id: number; item: string; n: number; day: string };
  const sales: Sale[] = Array.from({ length: 400 }, (_, i) => ({ id: i, item: `Item ${i + 1}`, n: (i * 173) % 9000, day: `${1 + (i % 28)} Dec` }));
  const tableBox = h("div", { class: "vb", style: "padding:0" });
  tableBox.append(ui.table<Sale>({ label: "Sales", signal, scroller: tableBox, key: (s) => String(s.id), items: sales, columns: [{ label: "Item", width: "2fr", cell: (s) => s.item }, { label: "Day", cell: (s) => s.day }, { label: "Robux", num: true, sort: (a, b) => a.n - b.n, cell: (s) => s.n.toLocaleString("en") }] }).el);
  const shelf = ui.shelf({ label: "Recently played", items: ["Tower Climb", "Night Shift", "Boat Race", "Sky Farm", "Deep Mine", "Gravity"].map((t) => { const c = ui.card({ label: t, body: [h("b", null, t), h("div", { class: "muted small" }, "Yesterday")] }); c.style.width = "150px"; return c; }) });
  // lives in the page itself, like on a Roblox tile; the slot only shows it here
  const play = ui.tileButton({ icon: ui.iPlay, label: "Play", onPress() {} }).el, tile = h("div", { class: "tile" }, h("slot", { name: "tile" }));
  play.slot = "tile"; host.append(play);
  const pill = h("div", { class: "item", style: "margin:0;background:var(--rx-surface-2)" }, ui.icon(ui.iEyeOff), h("b", null, "Streamer mode is on"));
  let off: (() => void) | null = null;
  const icons = Object.entries(ui).filter(([k, x]) => /^i[A-Z]/.test(k) && typeof x === "string") as [string, string][];

  box.append(h("div", { class: "g" },
    part("Buttons", "One filled button per view. Busy keeps its width.", row(ui.button({ label: "Join", kind: "primary", icon: ui.iPlay }).el, work.el, ui.button({ label: "Quiet", kind: "quiet" }).el, ui.button({ label: "Remove", kind: "danger" }).el, fav.el), row(ui.button({ label: "Small", size: "s" }).el, ui.button({ label: "Off", disabled: true }).el, ui.button({ label: "Joining", busy: true }).el, ui.iconButton({ icon: ui.iRefresh, label: "Refresh", kind: "normal" }).el), chips),
    part("Inputs", "Everything works with the keyboard and a screen reader.", h("div", { class: "two" }, name.el, ui.slider({ label: "Volume", min: 0, max: 100, value: 60, format: (x) => `${x}%` }).el), boxes, row(ui.select({ label: "Sort", value: "ping", choices: [{ value: "ping", label: "Best ping" }, { value: "few", label: "Fewest players" }, { value: "most", label: "Most players" }, { value: "fps", label: "Best fps" }], onChange() {} }).el, ui.colorField({ label: "Accent", value: "#c8161d", onChange() {} }).el, ui.toggle({ label: "Sound", checked: true, onChange() {} }).el), ui.searchField({ label: "Search settings", value: "servers", onSearch() {} }).el, h("div", { style: "height:12px" }), h("div", { class: "two" }, ui.textField({ label: "From", type: "date", value: "2026-12-01" }).el, ui.textField({ label: "Note", rows: 2, placeholder: "More than one line" }).el)),
    part("Tabs and switches", "The marker slides, the page follows its direction.", ui.segments({ label: "View", value: "a", choices: [{ value: "a", label: "All" }, { value: "f", label: "Friends" }, { value: "p", label: "Private" }], onChange() {} }).el, h("div", { style: "height:12px" }), ui.tabs({ label: "Game", value: "about", tabs: [{ value: "about", label: "About" }, { value: "servers", label: "Servers" }, { value: "store", label: "Store" }], panel: (t) => h("p", null, t === "about" ? "A tower with 100 floors. Each floor is harder than the last." : t === "servers" ? "214 servers are open. Sorted by ping." : "Nothing for sale here.") }).el, ui.disclosure({ label: "Details", body: () => h("p", null, "Opens to its own height. What is below glides along, nothing is squashed.") }).el, h("div", { class: "item" }, "The row below it")),
    part("Floating", "Grows from the control that opened it. Escape closes the top one.", row(more.el, pop.el, tip.el), row(ui.button({ label: "Message", onPress: () => ui.toast({ text: `Copied the server link${sent++ ? ` (${sent})` : ""}`, kind: "good", action: { label: "Undo", onPress() {} } }) }).el, ui.button({ label: "Problem", onPress: () => ui.toast({ text: "Roblox did not answer. Nothing was changed.", kind: "bad" }) }).el, ui.button({ label: "Remove account", kind: "danger", onPress: async () => { if (await ui.confirm({ title: "Remove Mika?", body: "This erases the saved login from this computer. The Roblox account itself does not change.", confirm: "Remove", danger: true })) ui.toast({ text: "Removed", kind: "good" }); } }).el, ui.button({ label: "Side panel", onPress: () => ui.openDialog({ title: "Edit layout", at: "side", body: h("p", null, "The page stays usable next to it.") }) }).el, ui.button({ label: "Status pill", onPress: () => { if (off) { off(); off = null; } else off = ui.dock(pill, "left"); } }).el)),
    part("Card to window", "One box from start to end.", h("div", { class: "cards" }, card("Tower Climb"), card("Night Shift"))),
    part("Numbers", "Only the digits that change roll.", h("div", { class: "row big" }, num.el), row(ui.button({ label: "+1", size: "s", onPress: () => bump(1) }).el, ui.button({ label: "+250", size: "s", onPress: () => bump(250) }).el, ui.button({ label: "-90", size: "s", onPress: () => bump(-90) }).el, ui.button({ label: "Step", size: "s", onPress: () => { p = p >= 1 ? 0 : p + 0.2; bar.set({ value: p }); } }).el), bar.el, h("div", { style: "height:12px" }), ui.progress({ label: "Working", value: null }).el),
    part("Long list", "2,000 rows, only the visible ones exist.", row(ui.button({ label: "Add", size: "s", onPress: () => { people = [{ id: next, name: `Player ${++next}`, n: 7 }, ...people]; many.items(people); } }).el, ui.button({ label: "Remove 2nd", size: "s", onPress: () => { people = people.filter((_, i) => i !== 1); many.items(people); } }).el, ui.button({ label: "Shuffle", size: "s", onPress: () => { people = [...people.slice(0, 5).reverse(), ...people.slice(5)]; many.items(people); } }).el), scroller),
    part("Table", "Sort by a header. The header stays, only visible rows exist.", tableBox),
    part("Card row", "Arrows know when there is no more.", shelf, h("div", { class: "row", style: "margin-top:16px" }, tile, h("span", { class: "muted" }, "A light button for Roblox's own tiles"))),
    part("Drag", "Mouse, finger, or Space and the arrows.", order),
    part("Loading to loaded", "The space is reserved, the content fades over it.", slot, ui.button({ label: "Load again", size: "s", onPress: load }).el),
    part("Badges and empty", "Colour always comes with a word.", row(ui.badge("Good", { tone: "good", dot: true }), ui.badge("Slow", { tone: "warn", dot: true }), ui.badge("Full", { tone: "bad" }), ui.badge("Pinned", { icon: ui.iPin }), ui.badge("Builders", { color: "#7a5cff" }), ui.avatar({ name: "Mika" }), ui.avatar({ name: "sol", size: 28 })), ui.emptyState({ title: "No servers match", text: "Loosen a filter and they show up here.", icon: ui.iServer, action: ui.button({ label: "Clear filters", size: "s" }).el })),
    part("Icons", "Only the ones you import are packed.", h("div", { class: "ics" }, ...icons.map(([k, x]) => { const i = ui.icon(x, 24); i.setAttribute("data-name", k); return i; })))));
  ui.sortable(order, { grip: "[data-rx-grip]", label: (i) => i.textContent ?? "", onMove() {}, signal });
}
