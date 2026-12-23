// The Organize box: pin, Best friend, title and categories of one person. Used on the Friends page, on profiles and for requests. Loaded at the first press.
import { h, hides, type Ctx } from "../../../core";
import { attr, button, iconButton, mask, real, tip, uid } from "../../../ui";
import { openPopover } from "../../../ui/float.shared";
import { collapse, reorder, swap } from "../../../ui/flow.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { iTrash } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { CAT_PALETTE, cleanTitle, EMPTY_CATS, isBest, MAX_CATS, TITLE_MAX, titleOf, type Category, type CategoryState } from "../data/cats";
import { changeCategory, newCategory, onSaved, readCats, readPins, removeCategory, saveTitle, setBest, setInCategory, setPin, whyNot } from "../data/store.shared";

const COLOURS = ["Gray", "Blue", "Teal", "Green", "Olive", "Orange", "Rust", "Rose", "Purple", "Indigo"]; // CAT_PALETTE, same order
const BACK = "M15 6l-6 6 6 6";
// The box may open from Roblox's own elements, in a root of the kit's making. Our few rules travel with it.
const CSS = `.fc{width:256px}.fc .col{display:grid;grid-template-columns:minmax(0,1fr);gap:4px}.fc h3{margin:0 0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc .k-ck{width:100%;min-height:36px}.fc .k-ck>span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc .sep{height:1px;margin:8px 0;background:var(--rx-line)}.fc .one{display:grid;grid-template-columns:28px 1fr}
.fc .dot{width:10px;height:10px;border-radius:50%;background:var(--c)}.fc .cat{display:grid;grid-template-columns:10px 1fr;align-items:center;gap:10px}
.fc .cats{max-height:220px;overflow:hidden auto;scrollbar-width:thin}
.fc .head{display:flex;align-items:center;gap:4px;margin-bottom:6px}.fc .head h3{margin:0}
.fc .row{display:flex;align-items:center;gap:6px}.fc .row>.k-fd{flex:1;min-width:0}
.fc .sw{flex:none;width:24px;height:24px;padding:0;border:0;border-radius:50%;background:var(--c);cursor:pointer;box-shadow:inset 0 0 0 1px var(--rx-line)}
.fc .sw[aria-checked=true]{box-shadow:0 0 0 2px var(--rx-surface-2),0 0 0 4px var(--rx-emph)}
.fc .pal{display:flex;flex-wrap:wrap;gap:10px;padding:8px 4px}.fc .new{display:grid;gap:4px;margin-top:8px}.fc .err{color:var(--rx-neg)}.fc p{margin:0}`;

/** Ten colours, one tab stop, arrow keys inside. */
function palette(label: string, now: string, pick: (hex: string) => void): HTMLElement {
  const all = CAT_PALETTE.map((c, i) => h("button", { type: "button", class: "sw", role: "radio", "aria-checked": String(c === now), "aria-label": COLOURS[i], title: COLOURS[i], tabindex: c === now ? 0 : -1, style: `--c:${c}` }));
  if (!all.some((b) => b.tabIndex === 0) && all[0]) all[0].tabIndex = 0; // a colour from an older version is not one of the ten
  const mark = (i: number) => all.forEach((b, n) => { attr(b, "aria-checked", String(n === i)); b.tabIndex = n === i ? 0 : -1; });
  all.forEach((b, i) => {
    b.addEventListener("click", (e) => { if (!real(e)) return; mark(i); pick(CAT_PALETTE[i] ?? CAT_PALETTE[0]); });
    b.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d || !e.isTrusted) return;
      e.preventDefault(); all[(i + d + all.length) % all.length]?.focus();
    });
  });
  return h("div", { class: "pal", role: "radiogroup", "aria-label": label }, all);
}

export function openOrganize(ctx: Pick<Ctx, "undo" | "get" | "signal">, anchor: HTMLElement, who: { me: number; id: number; name: string; /** Default true. false: only the categories, unless a pin or title is there to take away. */ friend?: boolean }): void {
  const { me, id, name } = who, box = h("div"), undo: (() => void)[] = [];
  let cats: CategoryState = EMPTY_CATS, pins: number[] = [], open = true, commit = () => {}, follow = () => {}, shut = () => {}, more: HTMLElement | null = null;

  // ── the person ──
  const main = (): HTMLElement => {
    const err = h("p", { class: "err small", role: "status" });
    /** The tick goes back by itself when the save was refused; this says why. */
    const ask = (run: () => Promise<unknown>) => run().then(() => { err.textContent = ""; }, (e: unknown) => { err.textContent = whyNot(e); throw e; });
    const close = who.friend !== false || pins.includes(id) || isBest(cats, id) || !!titleOf(cats, id), own = close && ctx.get("friends.categorize");
    const pin = checkbox({ label: "Pin to top", checked: pins.includes(id), onChange: (on) => ask(() => setPin(me, id, on)) });
    const best = checkbox({ label: "Best friend", checked: isBest(cats, id), onChange: (on) => ask(() => setBest(me, id, on)) });
    const list = h("div", { class: "cats", role: "group", "aria-label": "Categories" });
    let boxes = new Map<string, ReturnType<typeof checkbox>>(), drawn = "";
    const has = (c: Category) => !!cats.assign[id]?.includes(c.id);
    follow = () => {
      pin.set({ checked: pins.includes(id) }); best.set({ checked: isBest(cats, id) });
      const sig = JSON.stringify(cats.defs);
      if (sig === drawn) { for (const d of cats.defs) boxes.get(d.id)?.set({ checked: has(d) }); return; }
      drawn = sig; boxes = new Map();
      list.replaceChildren(...cats.defs.length ? cats.defs.map((d) => {
        const c = checkbox({ label: d.name, checked: has(d), onChange: (on) => ask(() => setInCategory(me, id, d.id, on)) });
        boxes.set(d.id, c);
        return mask(h("div", { class: "cat" }, h("span", { class: "dot", style: `--c:${d.color}` }), c.el), "friends");
      }) : [h("p", { class: "muted small" }, "No categories yet.")]);
    };
    follow();

    let field: HTMLElement | null = null;
    commit = () => {};
    if (own && ctx.get("friends.titles")) {
      let saved = titleOf(cats, id);
      const f = textField({
        label: `Title, up to ${TITLE_MAX} characters`, placeholder: "e.g. brother, duo partner", value: saved, maxLength: TITLE_MAX * 2,
        onInput: (v) => { if ([...v].length > TITLE_MAX) f.set({ value: [...v].slice(0, TITLE_MAX).join("") }); }, onSubmit: () => commit(),
      });
      commit = () => {
        const t = cleanTitle(f.input.value), was = saved;
        if (t === was) return;
        saved = t; f.set({ error: null });
        saveTitle(me, id, t).catch((e: unknown) => { saved = was; f.set({ error: whyNot(e) }); });
      };
      f.input.addEventListener("blur", () => commit());
      field = mask(f.el, "friends");
    }
    return h("div", { class: "col" }, tip(h("h3", null, mask(h("span", null, name), "friends")), "friends", name), own && [pin.el, best.el, h("div", { class: "sep" })], field, field && h("div", { class: "sep" }),
      h("p", { class: "muted small" }, "Categories"), list, err, (more = button({ label: "Manage categories", kind: "quiet", size: "s", wide: true, onPress: () => { commit(); show(manage(), "right"); } }).el));
  };

  const remove = async (cat: string) => {
    const name = cats.defs.find((d) => d.id === cat)?.name, used = Object.values(cats.assign).filter((l) => l.includes(cat)).length, bad = (e: unknown) => { toast({ text: whyNot(e), kind: "bad" }); };
    shut(); // a press in the question is a press beside this box, which closes it anyway
    if (!name || !await confirm({ title: `Delete ${name}?`, body: `${used ? `The category goes, also from the ${used === 1 ? "person" : `${used} people`} in it.` : "Nobody is in it."} You can undo this right after.`, confirm: "Delete", danger: true, signal: ctx.signal })) return;
    removeCategory(me, cat).then((undo) => { toast({ text: `${hides("friends") ? "Category" : name} deleted`, ms: 8000, action: { label: "Undo", onPress: () => { undo().catch(bad); } } }); }, bad);
  };

  // ── all categories: rename, colour, delete, add ──
  const manage = (): HTMLElement => {
    commit = () => {};
    const rows = h("div", { class: "col" }), err = h("p", { class: "err small", role: "status" }), say = (e: unknown) => { err.textContent = whyNot(e); }, drawn = new Map<string, HTMLElement>();
    const row = (d: Category): HTMLElement => {
      const called = hides("friends") ? "this category" : d.name; // the bin shows its label
      const colour = h("div", { hidden: true, id: uid() });
      const sw = h("button", { type: "button", class: "sw", "aria-label": `Color of ${called}`, "aria-expanded": "false", "aria-controls": colour.id, style: `--c:${d.color}` });
      const fold = (on: boolean) => { attr(sw, "aria-expanded", String(on)); void collapse(colour, on); };
      colour.append(palette(`Color of ${called}`, d.color, (c) => { changeCategory(me, d.id, { color: c }).then(() => { sw.style.setProperty("--c", c); fold(false); sw.focus(); }, say); }));
      sw.addEventListener("click", (e) => { if (real(e)) fold(sw.getAttribute("aria-expanded") !== "true"); });
      let saved = d.name;
      const rename = () => {
        const v = f.input.value.replace(/\s+/g, " ").trim(), was = saved;
        if (v === was) return;
        saved = v; err.textContent = "";
        changeCategory(me, d.id, { name: v }).catch((e: unknown) => { saved = was; f.set({ value: was }); say(e); });
      };
      const f = textField({ label: `Name of ${called}`, hideLabel: true, value: d.name, maxLength: 24, onSubmit: rename });
      f.input.addEventListener("blur", rename);
      return h("div", null, h("div", { class: "row" }, sw, mask(f.el, "friends"), iconButton({ icon: iTrash, label: `Delete ${called}`, onPress: () => void remove(d.id) }).el), colour);
    };
    const add = button({ label: "Add", onPress: () => make() });
    let colour: string = CAT_PALETTE[0];
    const text = textField({ label: "New category", hideLabel: true, placeholder: "New category", maxLength: 24, onSubmit: () => make() });
    const free = () => CAT_PALETTE.find((c) => !cats.defs.some((d) => d.color === c)) ?? CAT_PALETTE[0], pick = h("div");
    const offer = () => { colour = free(); pick.replaceChildren(palette("Color of the new category", colour, (c) => { colour = c; })); };
    const make = () => {
      err.textContent = "";
      add.set({ busy: true });
      newCategory(me, text.input.value, colour).then(({ state }) => { cats = state; text.set({ value: "" }); follow(); offer(); }, say).finally(() => { add.set({ busy: false }); text.input.focus(); });
    };
    const none = h("p", { class: "muted small" }, "No categories yet. Add one below.");
    follow = () => {
      void reorder(rows, () => {
        for (const [key, el] of drawn) if (!cats.defs.some((d) => d.id === key)) { el.remove(); drawn.delete(key); }
        for (const d of cats.defs) if (!drawn.has(d.id)) { const el = row(d); drawn.set(d.id, el); rows.append(el); }
        if (cats.defs.length) none.remove(); else rows.append(none);
      });
      add.set({ disabled: cats.defs.length >= MAX_CATS });
    };
    follow(); offer();
    return h("div", null, h("div", { class: "head" }, iconButton({ icon: BACK, label: "Back", size: "s", onPress: () => { show(main(), "left"); more?.focus({ preventScroll: true }); } }).el, h("h3", null, "Categories")),
      h("div", { class: "cats" }, rows), h("div", { class: "new" }, h("div", { class: "row" }, mask(text.el, "friends"), add.el), pick, err));
  };

  const show = (next: HTMLElement, from: "left" | "right") => { void swap(box, next, { from }); next.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }); };

  // Read first, so the box opens with everything in it.
  void Promise.all([readCats(me), readPins(me)]).then(([c, p]) => { cats = c; pins = p; return main(); }, (e: unknown) => h("p", { class: "err" }, whyNot(e))).then((first) => {
    if (!open || !anchor.isConnected) return;
    box.append(h("div", null, first));
    const f = openPopover(anchor, { label: `Organize ${name}`, body: h("div", { class: "fc" }, h("style", null, CSS), box) });
    onSaved({ undo: (run) => { undo.push(run); } }, me, { pins(p) { pins = p; follow(); }, cats(c) { cats = c; follow(); } });
    shut = f.close;
    ctx.undo(() => f.close());
    void f.closed.then(() => { open = false; commit(); for (const run of undo) run(); });
  });
}
