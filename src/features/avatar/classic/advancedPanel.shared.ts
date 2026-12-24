// "Advanced": wear by link or ID, take off, order layers, adjust accessories. And the status line the avatar tools share.
import { h, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { button, iconButton } from "../../../ui";
import { collapse, emptyState, segments, skeleton, swap } from "../../../ui/flow.shared";
import { slider, textField } from "../../../ui/forms.shared";
import { iClose, iEdit, iGrip } from "../../../ui/icons";
import { sortable } from "../../../ui/list.shared";
import { addMany, getRules, gridCaps, layerSequence, onWorn, placeLayer, sameExtras, wornNow, type Edit, type Look, type Rules, type WAsset } from "../api/avatar.shared";
import { findPasted } from "../api/items.shared";
import { askAndWear, toneOf, wearNow, type Answer } from "../ask.shared";
import { LAYER_HINT } from "../look/groups";
import { AXES, AXIS_NAMES, canRefine, ends, flip, mergeRefine, REFINE_DEFAULT, refineBounds, refineOf, withRefine, type Refine } from "../look/refine";
import { cutText } from "../look/refs";
import { failed } from "../view.shared";
import { onTouched, redraw } from "./page.shared";

export const ADVANCED_CSS = `
.say:empty{display:none}
.worn{margin:0;padding:0;list-style:none}.worn:focus{outline:none}
.worn>li+li{border-top:1px solid var(--rx-line)}
.worn .line{display:flex;align-items:center;gap:var(--rx-s2);min-height:48px;padding:var(--rx-s1) 0}
.worn .what{flex:1;min-width:0}.worn .what>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.worn .what b{font-weight:600;color:var(--rx-text-strong)}
.worn .acts{display:flex;flex:none}
.worn .adjust{padding:var(--rx-s1) 0 var(--rx-s3)}
.layers{padding-bottom:var(--rx-s3)}.layers>:is(h4,p){margin:0}`;

export type Report = (text: string, tone?: "good" | "bad", undo?: () => void) => void;
/** Time to read it and to press Undo, before it looks like news of a later change. */
const GOOD_MS = 12_000;

/** One line that says how a change went. */
export function reporter(ctx: Ctx): { el: HTMLElement; say: Report } {
  const el = h("div", { class: "row say small muted", role: "status" });
  let stop = () => {};
  const say: Report = (text, tone, undo) => {
    stop(); stop = () => {};
    el.setAttribute("class", `row say small ${tone === "good" ? "ok" : tone === "bad" ? "err" : "muted"}`);
    el.replaceChildren(...(text ? [h("span", null, text)] : []), ...(text && undo ? [button({ label: "Undo", size: "s", kind: "quiet", onPress: () => { say(""); undo(); } }).el] : []));
    if (!text) return;
    if (ctx.signal.aborted) void import("../../../ui/toast.shared").then(({ toast }) => { toast({ text, kind: tone ?? "info" }); }); // nobody sees the line any more
    else if (tone === "good") stop = ctx.after(GOOD_MS, () => say(""));
  };
  return { el, say };
}

const goneText = (name: string) => `"${name}" is not on your avatar any more, so nothing was changed.`;
const KINDS = [{ value: "position", label: "Move" }, { value: "rotation", label: "Turn" }, { value: "scale", label: "Resize" }] as const;
type Kind = keyof Refine;
/** Roblox allows about half a unit in all: a hundredth is a step the eye can see and the fingers can hit. */
const HUNDREDTHS = { step: 0.01, read: (v: number) => v.toFixed(2) }, DEGREES = { step: 1, read: (v: number) => `${Math.round(v)}°` };
const joined = (reasons: string[]) => reasons.join(" · "); // they come without a full stop

/** What a change came to, what to say when it worked, and the way back. */
type End = { r: Answer; good: string; undo?: (() => void) | undefined };
/** Busy until the work it started is over. */
const hold = (b: { set(p: { busy: boolean }): void }, work: Promise<void>): void => { b.set({ busy: true }); void work.finally(() => b.set({ busy: false })); };
type Line = { el: HTMLElement; set(a: WAsset, grip: boolean): void };

export function advanced(ctx: Ctx, say: Report): HTMLElement {
  let look: Look | null = null, rules: Rules | null = null, asking: Promise<Rules> | undefined;
  let reads = 0, waiting = 0, missed = false, chasing = false, queue: Promise<void> = Promise.resolve();
  /** Layers as shown, the outermost first. While `moves` are waiting it is the user's order, not Roblox's. */
  let shown: number[] = [], moves = 0;
  const lines = new Map<number, Line>();

  // ── what is worn ──
  const wait = () => skeleton("text", { count: 4 }), body = h("div");
  const layers = h("ul", { class: "worn", tabindex: -1, "aria-label": "Layered clothing" }), others = h("ul", { class: "worn", tabindex: -1, "aria-label": "Worn items" });
  const layerBox = h("section", { class: "layers" }, h("h4", null, "Layered clothing"), h("p", { class: "small muted" }, LAYER_HINT), layers);
  const list = h("div", null, layerBox, others), nothing = emptyState({ title: "You wear no items" });
  let view: HTMLElement = wait();
  body.append(view);
  const turnTo = (next: HTMLElement) => { if (next !== view) { view = next; void swap(body, next, { from: "fade" }); } };

  const needRules = (): Promise<Rules> => asking ??= getRules(ctx).then((r) => { rules = r; draw(); return r; }, (e: unknown) => { asking = undefined; throw e; });
  /** Without the rules no row has "Adjust", and a change that works loads nothing: so they are asked for again without one. */
  function chaseRules(): void {
    if (chasing || ctx.signal.aborted) return;
    chasing = true;
    ctx.after(15_000, () => { void ctx.again(needRules).finally(() => { chasing = false; }); });
  }
  async function load(more = 2): Promise<void> {
    if (ctx.signal.aborted) return;
    const n = ++reads;
    needRules().catch(chaseRules);
    try { const l = await wornNow(ctx); if (n === reads) show(l); }
    catch (e) {
      if (n !== reads || ctx.signal.aborted) return;
      if (!look) turnTo(failed("Couldn't load what you wear.", e, () => { turnTo(wait()); void load(); }));
      else if (more) ctx.after(15_000, () => { if (n === reads) void load(more - 1); }); // the old list stays meanwhile
    }
  }
  function show(l: Look): void { reads++; look = l; draw(); }
  /** Only what differs is touched: a row somebody works in stays where it is. */
  function fit(box: HTMLElement, els: HTMLElement[]): void {
    for (const c of [...box.children]) if (!els.includes(c as HTMLElement)) { if (c.matches(":focus-within")) box.focus({ preventScroll: true }); c.remove(); }
    els.forEach((el, i) => { const at = box.children[i]; if (at === el) return; if (at) at.insertAdjacentElement("beforebegin", el); else box.append(el); });
  }
  function draw(): void {
    if (!look || ctx.signal.aborted) return;
    if (layers.querySelector("[data-rx-lifted]")) { ctx.after(300, draw); return; } // a row is in the user's hand: the places must not change under it
    const { assets } = look, worn = new Map(assets.map((a) => [a.id, a])), now = layerSequence(assets).map((a) => a.id).reverse();
    shown = moves ? [...shown.filter((id) => now.includes(id)), ...now.filter((id) => !shown.includes(id))] : now;
    for (const id of lines.keys()) if (!worn.has(id)) lines.delete(id);
    const row = (a: WAsset): HTMLElement => {
      let l = lines.get(a.id);
      if (!l) lines.set(a.id, l = line(a));
      l.set(a, now.length > 1 && now.includes(a.id));
      return l.el;
    };
    fit(layers, shown.map((id) => row(worn.get(id)!)));
    fit(others, assets.filter((a) => !now.includes(a.id)).map(row));
    layerBox.hidden = !now.length;
    turnTo(assets.length ? list : nothing);
  }

  // ── changes ──
  /** One after the other: `go` starts when the last one is over. `over` runs before the list is drawn. */
  function turn(doing: string, go: () => Promise<End>, over?: (done: boolean) => void): Promise<void> {
    waiting++; say(doing);
    const mine = queue.then(async () => {
      reads++; // what was asked before this is old news
      const { r, good, undo } = await go(), done = r.state === "done";
      waiting--; over?.(done);
      if (r.look) show(r.look); else draw();
      if (!waiting && (!r.look || missed)) { missed = false; void load(); }
      if (done) { say(good, "good", undo); redraw(); } else say(r.text, toneOf(r));
    });
    queue = mine.catch(() => {}); // a fault in one must not hold up the next
    return mine;
  }
  /** A change that is plain from its button. `back`: from what was worn before and after it to the edit that undoes it. */
  function change(label: string, doing: string, good: string, edit: Edit, back?: { good: string; edit(before: Look, after: Look): Edit }, over?: (done: boolean) => void): Promise<void> {
    return turn(doing, async () => {
      const seen: Look[] = [], r = await wearNow(ctx, (cur) => { const out = edit(cur); if (!("error" in out)) seen.splice(0, 2, cur, out); return out; }, label), [before, after] = seen;
      return { r, good, undo: back && before && after ? () => { void change(`Undo: ${label}`, "Undoing it...", back.good, back.edit(before, after)); } : undefined };
    }, over);
  }
  const takeOff = ({ id, name }: WAsset) => change(`Take off ${name}`, `Taking off "${name}"...`, `You took off "${name}".`,
    (cur) => cur.assets.some((a) => a.id === id) ? { ...cur, assets: cur.assets.filter((a) => a.id !== id) } : { error: goneText(name) },
    { good: `Undone: you wear "${name}" again.`, edit: (before) => (cur) => { const was = before.assets.find((a) => a.id === id); return !was || cur.assets.some((a) => a.id === id) ? cur : { ...cur, assets: [...cur.assets, was] }; } });
  /** `to` makes the wanted numbers from the ones the item has when it is sent. */
  const refineEdit = ({ id, name }: WAsset, to: (now: Refine) => Refine): Edit => (cur) => {
    const now = cur.assets.find((a) => a.id === id);
    if (!now) return { error: goneText(name) };
    const out = withRefine(cur.assets, id, to(refineOf(now)), rules);
    return "error" in out ? out : { ...cur, assets: out.assets };
  };
  const refine = (a: WAsset, doing: string, good: string, to: (now: Refine) => Refine, over?: (done: boolean) => void) => change(`Adjust ${a.name}`, doing, good, refineEdit(a, to), {
    good: `Undone: "${a.name}" is as it was.`,
    edit: (before, after) => { const [was, is] = [before, after].map((l) => l.assets.find((x) => x.id === a.id)); return refineEdit(a, (now) => was && is ? mergeRefine(refineOf(is), refineOf(was), now) : now); }, // only the numbers this press changed
  }, over);

  function reorder(from: number, to: number): void {
    const id = shown[from], a = look?.assets.find((x) => x.id === id);
    if (id === undefined || !a) return;
    const saw = shown, wanted = saw.filter((x) => x !== id);
    wanted.splice(to, 0, id);
    shown = wanted; moves++;
    void change(`Move ${a.name}`, "Saving the new order...", `"${a.name}" has its new place.`, (cur) => {
      const inner = layerSequence(cur.assets).map((x) => x.id), is = (x: number) => inner.includes(x);
      if (!is(id)) return { error: goneText(a.name) };
      if (saw.filter(is).join() !== [...inner].reverse().join()) return { error: "Your layers changed somewhere else, so nothing was sent. Look at the order again." };
      const assets = placeLayer(cur.assets, inner, id, inner.length - 1 - wanted.filter(is).indexOf(id));
      return assets ? { ...cur, assets } : { error: `"${a.name}" is already in that place.` };
    }, { good: `Undone: "${a.name}" is back in its place.`, edit: (before) => (cur) => {
      // back between its old neighbours, as far as they are still worn. The other layers keep their order
      const inner = layerSequence(cur.assets).map((x) => x.id), old = layerSequence(before.assets).map((x) => x.id).filter((x) => inner.includes(x)), at = old.indexOf(id);
      if (at < 0) return { error: goneText(a.name) };
      const rest = inner.filter((x) => x !== id), under = old[at - 1], above = old[at + 1];
      if (under === undefined && above === undefined) return cur;
      const assets = placeLayer(cur.assets, inner, id, under === undefined ? rest.indexOf(above!) : rest.indexOf(under) + 1);
      return assets ? { ...cur, assets } : cur;
    } }, () => { moves--; });
  }

  // ── a row ──
  function line(first: WAsset): Line {
    let a = first, form: ReturnType<typeof adjuster> | null = null;
    const grip = iconButton({ icon: iGrip, label: `Move ${a.name}`, kind: "quiet", size: "s" }), fold = h("div", { hidden: true });
    grip.el.setAttribute("data-rx-grip", "");
    const adjust = iconButton({ icon: iEdit, label: `Adjust ${a.name}`, kind: "quiet", size: "s", pressed: false, onPress: () => {
      if (form) form = null; else { form = adjuster(a); fold.replaceChildren(form.el); }
      adjust.set({ pressed: !!form }); void collapse(fold, !!form);
    } });
    const off = iconButton({ icon: iClose, label: `Take off ${a.name}`, kind: "quiet", size: "s", onPress: () => hold(off, takeOff(a)) });
    const el = h("li", { "data-rx": "adv-item", "data-id": a.id }, h("div", { class: "line" }, h("div", { class: "what" }, h("b", { title: a.name }, a.name), h("span", { class: "small muted" }, a.assetType.name)), h("div", { class: "acts" }, grip.el, adjust.el, off.el)), fold);
    return { el, set(next, movable) {
      grip.el.hidden = !movable; adjust.el.hidden = !canRefine(rules, next.assetType.id);
      const same = sameExtras(a, next);
      a = next;
      if (!same) form?.follow(a);
    } };
  }
  function adjuster(a: WAsset): { el: HTMLElement; follow(a: WAsset): void } {
    let kind: Kind = "position", was = refineOf(a), mine = structuredClone(was), knobs: (() => void)[] = [];
    const bounds = refineBounds(rules, a.assetType.name), box = h("div");
    const sliders = () => {
      const k = kind, { step, read } = k === "rotation" ? DEGREES : HUNDREDTHS, els = AXES.map((axis) => {
        const side = flip(k, axis), [min, max] = ends(bounds, k, axis), seen = () => mine[k][axis] * side;
        const take = (v: number) => { mine = { ...mine, [k]: { ...mine[k], [axis]: v * side } }; };
        const bar = slider({ label: AXIS_NAMES[k][axis], min, max, step, value: seen(), format: read, onInput: take });
        return { el: bar.el, put: () => bar.set({ value: seen() }) };
      });
      knobs = els.map((x) => x.put);
      return h("div", { class: "stack" }, els.map((x) => x.el));
    };
    const put = () => { for (const k of knobs) k(); };
    const choice = segments<Kind>({ label: `What to change on ${a.name}`, value: kind, choices: [...KINDS], size: "s", onChange: (v) => { kind = v; void swap(box, sliders(), { from: "fade" }); } });
    const apply = button({ label: "Apply", size: "s", onPress: () => {
      const from = was, to = structuredClone(mine); // the sliders can move on while this waits
      hold(apply, refine(a, `Adjusting "${a.name}"...`, `"${a.name}" is adjusted.`, (now) => mergeRefine(from, to, now)));
    } });
    const reset = button({ label: "Reset", size: "s", kind: "quiet", onPress: () => {
      hold(reset, refine(a, `Resetting "${a.name}"...`, `"${a.name}" is back to Roblox's default.`, () => structuredClone(REFINE_DEFAULT), (done) => { if (done) { was = structuredClone(REFINE_DEFAULT); mine = structuredClone(was); put(); } }));
    } });
    box.append(sliders());
    return { el: h("div", { class: "stack adjust" }, h("div", null, choice.el), box, h("div", { class: "row" }, apply.el, reset.el)),
      /** The item changed: what the user moved and did not send stays, the rest follows. */
      follow(next) { const now = refineOf(next); mine = mergeRefine(was, mine, now); was = now; put(); } };
  }

  // ── wear by ID ──
  const ids = textField({ label: "Item links or IDs", placeholder: "One or more, with spaces or line breaks between", rows: 3 });
  const wrong = (errors: string[], cut = "") => { ids.set({ error: joined([...errors, cut].filter(Boolean)) || null }); };
  const wear = button({ label: "Wear", size: "s", onPress: () => hold(wear, wearPasted(ids.input.value)) });
  async function wearPasted(text: string): Promise<void> {
    say("Looking up the items..."); wrong([]);
    let known: Rules, found: Awaited<ReturnType<typeof findPasted>>;
    try { known = await needRules(); found = await findPasted(ctx, text, known); }
    catch { if (!ctx.signal.aborted) say("Your links and IDs couldn't be checked, so nothing was put on. Try again.", "bad"); return; }
    if (ctx.signal.aborted) return;
    const { items, errors } = found, [one] = items, n = many(items.length, "item"), cut = cutText(text);
    wrong(errors, cut);
    if (!one) { say(""); return; }
    // true while the question is open and after the yes
    await turn("After your yes, your items go on. That can take a moment.", async () => {
      let p: ReturnType<typeof addMany> | null = null;
      const edit: Edit = (cur) => { const add = p = addMany(cur.assets, items, known, gridCaps(known)); return add.added.length ? { ...cur, assets: add.assets } : { error: joined(add.errors) || "There is nothing to wear." }; };
      const r = await askAndWear(ctx, { title: items.length === 1 ? `Wear "${one.name}"?` : `Wear ${n}?`, confirm: "Wear", label: `Wear ${n}`, edit });
      const last = p as ReturnType<typeof addMany> | null; // set in there, which the type check can't see
      if (r.state === "done" && last?.errors.length) wrong([...errors, ...last.errors], cut);
      return { r, good: r.same ? r.text : `You wear ${(last?.added ?? items).map((a) => `"${a.name}"`).join(", ")} now.` };
    });
  }

  sortable(layers, { grip: "[data-rx-grip]", signal: ctx.signal, label: (el) => el.querySelector("b")?.textContent ?? "", onMove: reorder });
  onWorn(ctx, show);
  onTouched(ctx, () => { if (waiting) missed = true; else void load(); });
  void load();
  return h("div", { class: "stack", "data-rx": "advanced" }, ids.el, h("div", null, wear.el), body);
}
