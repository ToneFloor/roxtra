// The UGC Tester's window: paste item ids or links and see them together on a figure. Only a preview: nothing is bought, worn or saved.
import { h, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { whoIs, type Life } from "../../../core/net";
import { button, exit, iconButton } from "../../../ui";
import { failed, reorder, segments } from "../../../ui/flow.shared";
import { checkbox, colorField, textField } from "../../../ui/forms.shared";
import { iTrash } from "../../../ui/icons";
import { copy, undoable } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { ASSET_NAME, asAvatar3dError, Avatar3dError, loadViewer, lookToV2, plainNote, previewable, renderBody, wornLook, type Orbit, type V2Avatar, type ViewerHandle } from "../../avatar/public";
import { find } from "./find";
import { composeLook, hex6, layeredOnR6, whyNot, type Look, type Rig, type TestItem } from "./look";
import { MAX_REFS, takeRefs, type Ref } from "./refs";

const CSS = `
.k-wn.k-l{width:min(1080px,100%)}
.t-win{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,400px);gap:var(--rx-s5);align-items:start}
.t-fig,.t-side{display:grid;gap:var(--rx-s3);min-width:0}
.t-fig{position:sticky;top:0;container-type:inline-size}
.stage{position:relative;height:clamp(300px,52vh,560px);border-radius:var(--rx-r3);background:var(--rx-surface-0);overflow:hidden}
.t-view{position:absolute;inset:0}.t-view.t-wait{opacity:0;pointer-events:none}
.t-sign{position:absolute;z-index:1;inset:var(--rx-s2) auto auto var(--rx-s2);padding:var(--rx-s1) var(--rx-s2);border-radius:var(--rx-r1);background:var(--rx-surface-2);pointer-events:none}
.t-msg{position:absolute;inset:0;display:grid;place-content:center;padding:var(--rx-s5);overflow:auto}
.t-hint{min-height:32px}.t-hint.t-warn{color:var(--rx-warn)}
@container (width>=440px){.t-hint.muted{visibility:hidden}} /* from here on the viewer writes its own hint next to its buttons */
.t-pick{display:flex;flex-wrap:wrap;gap:var(--rx-s3) var(--rx-s5)}.t-pick b,.t-color>b{display:block;margin-bottom:var(--rx-s1)}
.t-tones,.t-bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2)}
.t-tone{width:32px;height:32px;padding:0;border:1px solid var(--rx-line-strong);border-radius:50%;cursor:pointer}
.t-tone[aria-pressed=true]{box-shadow:0 0 0 2px var(--rx-surface-1),0 0 0 4px var(--rx-emph)}
.t-other{display:flex;align-items:center;gap:var(--rx-s2);margin-top:var(--rx-s2)}.t-other.t-idle>:last-child{opacity:.65}
.t-said{min-height:20px}
.t-list{max-height:max(240px,44vh);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.t-row{display:flex;align-items:center;gap:var(--rx-s3);padding:var(--rx-s2) 0;border-bottom:1px solid var(--rx-line)}
.t-pic{flex:none;width:48px;height:48px;border-radius:var(--rx-rp);background:var(--rx-surface-3);overflow:hidden}
.t-pic img{display:block;width:100%;height:100%}.t-pic img:not([src]){visibility:hidden}
.t-text{flex:1;min-width:0;overflow-wrap:anywhere}.t-text small{display:block}
.t-row.t-off>.t-pic{opacity:.4}.t-row.t-off a{opacity:.6}
@media (width<820px){.t-win{grid-template-columns:minmax(0,1fr)}.t-fig{position:static}}`;

/** Body colours: human skin from light to dark, and the mannequin's grey. */
const GREY = "A3A2A5";
const TONES: readonly (readonly [string, string])[] = [
  ["Very light", "F8E3D6"], ["Light", "EFC9AE"], ["Light beige", "DDAE8B"], ["Beige", "C8946C"], ["Tan", "AD7650"],
  ["Light brown", "8E5A3A"], ["Brown", "704329"], ["Dark brown", "53301F"], ["Very dark", "3A2118"], ["Grey", GREY],
];
const PAUSE = 700; // Roblox limits how often it builds a model: quick changes wait for each other
const SELF_TRIES = 2; // `failed` counts by its words, and those hold a changing number of seconds

type Row = { item: TestItem; order: number; el: HTMLElement; off: HTMLElement };
type View = { el: HTMLElement; model: ViewerHandle };
type Tester = { add(refs: readonly Ref[]): Promise<void> };
let current: Tester | null = null;

const written = ({ id, kind }: Ref): string => (kind === "bundle" ? `https://www.roblox.com/bundles/${id}/` : String(id));
/** "HairAccessory" to "Hair Accessory". */
function kindName(type: number): string {
  const name = ASSET_NAME[type];
  return name ? name.split(/(?<=[a-z])(?=[A-Z])/).join(" ").replace("TShirt", "T-Shirt") : `Type ${type}`;
}
/** The viewer's kind of error, also for what the reads throw. */
function modelError(e: unknown): Avatar3dError {
  const answer = e as { status?: number; retryAfter?: number } | null | undefined;
  let x = asAvatar3dError(e);
  switch (answer?.status) {
    case 401: case 403: return new Avatar3dError("login");
    case 429: x = new Avatar3dError("rate", "rate", Number(answer.retryAfter) || 0);
  }
  return x.kind === "rate" && !x.retryAfter ? new Avatar3dError("rate", x.message, 30) : x; // what plainNote says then: it must not be tried earlier
}

/** Opens the window with these items, or puts them into the open one. Done when they are in the list. */
export async function openTester(ctx: Ctx, refs: readonly Ref[], from?: Element): Promise<void> {
  if (ctx.signal.aborted) return;
  current ??= make(ctx, from, refs.length > 0);
  await current.add(refs);
}

/** `held`: items come with the opening. No model is built before they are looked up, so that one opening asks Roblox for one. */
function make(ctx: Ctx, from: Element | undefined, held: boolean): Tester {
  const off = new AbortController(), life: Life = { signal: AbortSignal.any([ctx.signal, off.signal]) };

  // ── the figure ──
  const pick: Pick<Look, "rig" | "color"> = { rig: null, color: null }; // null: as the figure has it
  let mannequin = false, list: Row[] = [];
  let mine: V2Avatar | null = null, asking: Promise<V2Avatar> | null = null;
  const own = () => asking ??= (async () => {
    const id = await whoIs(life);
    if (id === null) throw new Avatar3dError("login");
    return mine = lookToV2(await wornLook(life, id));
  })().catch((e: unknown) => { asking = null; throw e; });
  const look = (): Look => ({ ...pick, base: mannequin ? null : mine, items: list.map((r) => r.item) });

  // ── the model ──
  let shown: View | null = null, next: View | null = null, orbit: Orbit | null = null, msg: HTMLElement | null = null, turn = 0, timer = 0, fails = 0;
  const sign = h("div", { class: "t-sign small", hidden: true }, "Building the model…");
  const stage = h("div", { class: "stage", tabindex: -1 }, sign), hint = h("p", { "aria-live": "polite" });
  const drop = (v: View | null) => { v?.model.destroy(); v?.el.remove(); };
  const tell = () => {
    const warn = layeredOnR6(look()), text = warn ? "Layered clothing doesn't show on R6 bodies. Choose R15 to see it." : "Drag to turn, Shift and drag to move, scroll to zoom.";
    hint.className = `t-hint small ${warn ? "t-warn" : "muted"}`;
    if (hint.textContent !== text) hint.textContent = text;
  };
  const again = (wait: number) => {
    turn++; clearTimeout(timer); drop(next); next = null;
    if (msg) { if (msg.matches(":focus-within")) stage.focus(); msg.remove(); msg = null; }
    sign.hidden = false;
    if (!held) timer = window.setTimeout(() => void build(), wait);
  };
  const change = (wait = PAUSE) => { fails = 0; tell(); again(wait); };
  async function build(): Promise<void> {
    const now = turn, late = () => now !== turn || life.signal.aborted;
    try {
      if (!mannequin) await own();
      if (late()) return;
      tell(); // only now is the avatar's own rig known
      const viewer = await loadViewer();
      if (late()) return;
      const el = h("div", { class: "t-view t-wait" });
      stage.append(el);
      // `orbit` is read when the model is there: the old one can be turned until then. Only the first turns by itself: a later one keeps the angle
      const model = viewer.mountViewer(life, el, renderBody(composeLook(look()).avatar), { rateLimitUi: false, autoRotate: !shown && !orbit, get orbit() { return shown?.model.orbit() ?? orbit; } });
      next = { el, model };
      await model.ready;
      if (late()) return;
      const old = shown;
      shown = next; next = null; fails = 0; sign.hidden = true;
      el.className = "t-view";
      if (old?.el.matches(":focus-within")) stage.focus(); // its buttons go with it
      if (old) void exit(old.el, { to: "fade" }).finally(() => drop(old)); // the viewer fades the new one in meanwhile
    } catch (e) { if (!late()) fail(modelError(e)); }
  }
  function fail(e: Avatar3dError): void {
    orbit = shown?.model.orbit() ?? orbit;
    drop(shown); drop(next); shown = next = null; sign.hidden = true;
    const words = plainNote(e.kind, e.retryAfter), final = e.kind === "login" || e.kind === "nowebgl";
    msg = h("div", { class: "t-msg" }, final ? h("p", { role: "alert" }, words) : failed(words, fails++ < SELF_TRIES ? e : null, () => again(0)));
    stage.append(msg);
  }

  // ── the list ──
  const undos = new Set<() => void>(), rows = h("ul", { class: "t-list", "aria-label": "Items" });
  const none = h("p", { class: "muted" }, "Nothing here yet. Paste shirts, pants, T-shirts, accessories, layered clothing, heads, faces, body parts or whole bundles, as IDs or links.");
  const has = (id: number) => list.some((r) => r.item.id === id);
  const draw = () => {
    const empty = !list.length, stay = new Set<Element>(list.map((r) => r.el));
    none.hidden = !empty; clear.set({ disabled: empty }); copyIds.set({ disabled: empty });
    // rows that stay are never moved: the list keeps the order they were pasted in
    void reorder(rows, () => {
      for (const el of [...rows.children]) if (!stay.has(el)) el.remove();
      list.forEach((r, i) => { const at = rows.children[i] ?? null; if (at !== r.el) rows.insertBefore(r.el, at); });
    });
  };
  const insert = (more: readonly Row[]) => { list = [...list, ...more].sort((a, b) => a.order - b.order); draw(); };
  function rowOf(found: TestItem, order: number): Row {
    const can = previewable(found.assetTypeId), item = can ? found : { ...found, on: false }, { id, name } = item, img = h("img", { alt: "" });
    const wear = checkbox({ label: `Wear ${name}`, hideLabel: true, checked: item.on, disabled: !can, onChange: (on) => { row.item = { ...row.item, on }; row.el.className = on ? "t-row" : "t-row t-off"; change(); } });
    const gone = iconButton({ icon: iTrash, label: `Remove ${name}`, onPress: () => remove(row) });
    const row: Row = { item, order, off: gone.el, el: h("li", { class: can ? "t-row" : "t-row t-off", "data-id": id }, h("div", { class: "t-pic" }, img),
      h("div", { class: "t-text" }, h("a", { href: `https://www.roblox.com/catalog/${id}/`, target: "_blank", rel: "noopener" }, name), h("small", { class: "muted" }, can ? kindName(item.assetTypeId) : whyNot(item.assetTypeId)), item.from ? h("small", { class: "muted" }, `From bundle ${item.from}`) : null),
      wear.el, gone.el) };
    thumb(life, "assets", id).then((url) => { if (url) img.src = url; }, () => {}); // no picture: its room stays empty
    return row;
  }
  function remove(row: Row): void {
    const i = list.indexOf(row);
    if (i < 0) return;
    list = list.filter((r) => r !== row); draw();
    (list[i] ?? list[i - 1])?.off.focus(); if (!list.length) field.input.focus();
    if (row.item.on) change();
    const { close } = undoable(`${row.item.name} removed`, () => {
      undos.delete(close);
      if (life.signal.aborted || has(row.item.id)) return;
      insert([row]);
      if (row.item.on) change();
    });
    undos.add(close);
  }
  const forget = () => { for (const close of undos) close(); undos.clear(); };

  // ── adding ──
  let pastes = 0, waiting = 0, news: string[] = [];
  const said = h("p", { class: "t-said", role: "status" });
  const say = () => { said.textContent = [...news, waiting ? `Looking up ${many(waiting, "item")}…` : ""].filter(Boolean).join(" "); };
  async function add(refs: readonly Ref[], extra = false): Promise<void> {
    if (!refs.length) return;
    if (!waiting) news = [];
    if (extra) news.push(`Only the first ${MAX_REFS} were taken. The rest is still in the field.`);
    const paste = ++pastes; // a paste that is answered late still goes before the ones after it
    waiting += refs.length; say();
    const found = await find(life, refs);
    if (life.signal.aborted) return;
    waiting -= refs.length;
    const opening = held && paste === 1;
    if (opening) held = false;
    const back: Ref[] = [], unknown: number[] = [], fresh = new Map<number, Row>();
    refs.forEach((ref, i) => {
      const items = found[i];
      if (!items || items.some((x) => x.lost)) back.push(ref);
      if (items && !items.length) unknown.push(ref.id);
      for (const x of items ?? []) if (!x.lost && !has(x.id) && !fresh.has(x.id)) fresh.set(x.id, rowOf(x, paste + fresh.size / 1e6));
    });
    const cannot = [...fresh.values()].filter((r) => !previewable(r.item.assetTypeId)).length;
    if (back.length) {
      field.set({ value: [...back.map(written), field.input.value].filter(Boolean).join("\n"), error: null });
      news.push(`Roblox gave no answer for ${back.length} of ${refs.length}. They are back in the field: press Add to try again.`);
    }
    if (unknown.length) news.push(`Roblox knows no bundle ${unknown.join(", ")}.`);
    if (cannot) news.push(`${many(cannot, "item")} can't be shown.`);
    say();
    if (fresh.size) insert([...fresh.values()]);
    if (opening || fresh.size > cannot) change(0); // the opening gets its figure also when nothing came
  }

  // ── the controls ──
  const field = textField({ label: "Item IDs or links", rows: 3, placeholder: "One or many, with spaces, commas or new lines between them", onInput: () => field.set({ error: null }) });
  const submit = () => {
    const { refs, rest } = takeRefs(field.input.value);
    if (!refs.length) { field.set({ error: "No IDs found. Paste item or bundle IDs, or links to their Roblox pages." }); return; }
    field.set({ value: rest.map(written).join("\n"), error: null });
    void add(refs, rest.length > 0);
  };
  field.input.setAttribute("data-rx-first", ""); // the window puts the cursor here
  (field.input as HTMLElement).addEventListener("keydown", (e) => {
    const sends = e.key === "Enter" && !(e.isComposing || e.shiftKey);
    if (sends) e.preventDefault(); // also while it is held down: no new line then
    if (sends && !e.repeat && e.isTrusted) submit();
  });
  const clear = button({ label: "Clear all", kind: "quiet", size: "s", disabled: true, onPress: async () => {
    const there = new Set(list);
    if (!await confirm({ title: "Clear the whole list?", body: "The list is saved nowhere. To keep it, cancel and press “Copy IDs” first.", confirm: "Clear all", danger: true, signal: life.signal }) || life.signal.aborted) return;
    list = list.filter((r) => !there.has(r)); // not what was looked up meanwhile
    forget(); draw(); change();
  } });
  const copyIds = button({ label: "Copy IDs", kind: "quiet", size: "s", disabled: true, onPress: () => copy([...new Set(list.map(({ item }) => written(item.from ? { id: item.from, kind: "bundle" } : { id: item.id, kind: "asset" })))].join("\n"), copyIds) });

  const bodies = segments({ label: "Body", value: "me", choices: [{ value: "me", label: "My avatar" }, { value: "grey", label: "Mannequin" }], onChange: (v) => { mannequin = v === "grey"; change(); } });
  const rigs = segments<Rig | "own">({ label: "Rig", value: "own", choices: [{ value: "own", label: "Original" }, { value: "R15", label: "R15" }, { value: "R6", label: "R6" }], onChange: (v) => { pick.rig = v === "own" ? null : v; change(); } });
  const paint = (hex: string | null, byField = false) => {
    if (hex === pick.color) return;
    pick.color = hex;
    const other = byField && !TONES.some(([, tone]) => tone === hex);
    original.set({ pressed: !hex });
    for (const t of tones) t.el.setAttribute("aria-pressed", String(t.hex === hex));
    if (!byField) picker.set({ value: `#${hex ?? GREY}` }); // it never shows a colour that no longer counts
    otherName.textContent = other ? "Other color (chosen)" : "Other color"; otherBox.className = other ? "t-other" : "t-other t-idle";
    change();
  };
  const original = button({ label: "Original", size: "s", pressed: true, onPress: () => paint(null) });
  const tones = TONES.map(([name, hex]) => {
    const el = h("button", { type: "button", class: "t-tone", "aria-label": `${name} #${hex}`, "aria-pressed": "false", title: name, style: { background: `#${hex}` } });
    el.addEventListener("click", (e) => { if (e.isTrusted) paint(hex); });
    return { hex, el };
  });
  const picker = colorField({ label: "Other color", value: `#${GREY}`, onChange: (v) => { const hex = hex6(v); if (hex) paint(hex, true); } });
  const otherName = h("span", { class: "small" }, "Other color"), otherBox = h("div", { class: "t-other t-idle" }, otherName, picker.el);

  // ── the window ──
  const me: Tester = { add };
  try {
    openDialog({
      title: from?.textContent?.trim() || "UGC Tester", size: "l", css: CSS, signal: life.signal, ...(from ? { from } : {}),
      onClose: () => { if (current === me) current = null; off.abort(); },
      body: h("div", { class: "t-win" },
        h("div", { class: "t-fig" }, stage, hint,
          h("div", { class: "t-pick" }, h("div", null, h("b", null, "Body"), bodies.el), h("div", null, h("b", null, "Rig"), rigs.el)),
          h("div", { class: "t-color", role: "group", "aria-label": "Body color" }, h("b", null, "Body color"), h("div", { class: "t-tones" }, original.el, tones.map((t) => t.el)), otherBox)),
        h("div", { class: "t-side" }, field.el, h("div", { class: "t-bar" }, button({ label: "Add", kind: "primary", onPress: submit }).el, copyIds.el, clear.el), said, none, rows)),
    });
    life.signal.addEventListener("abort", () => { clearTimeout(timer); forget(); }, { once: true }); // the views end with `life` by themselves
    if (held) own().catch(() => {}); // meanwhile; the build asks again if it failed
    change(0);
  } catch (e) { off.abort(); throw e; } // a window that opened only half must not take the next items
  return me;
}
